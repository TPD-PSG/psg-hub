// Group H&S stage 3 (10 Dec 2026): read a TWS risk assessment Word file (the RAMS 26 template) into
// the group layout. Only what the file says is taken: blanks stay blank (who is affected left
// unanswered, possible harm empty) for whoever reviews it to fill in. The TWS files hold one set of
// hazards with one score before and after, so each comes in as one hazard row.
import JSZip from "jszip";

export type ImportedRa = {
  ref: string | null; title: string; location: string | null; description: string | null;
  affected: Record<string, boolean>;
  hazard: { hazard: string; likelihood: number | null; severity: number | null; controls: string | null; furtherAction: string | null; revisedLikelihood: number | null; revisedSeverity: number | null };
  assessedName: string | null; assessedPosition: string | null; assessedAt: Date | null;
  counterName: string | null; counterAt: Date | null; reviewDue: Date | null;
};

const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const paraTexts = (xml: string) => (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map(p => unesc((p.match(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g) ?? []).map(t => t.replace(/<[^>]+>/g, "")).join("")).replace(/\s+/g, " ").trim()).filter(Boolean);
/** Each table as rows of cells, each cell its paragraphs. */
export function tablesOf(xml: string): string[][][][] {
  return (xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) ?? []).map(t => (t.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? []).map(r => (r.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? []).map(paraTexts)));
}
const flat = (cell: string[] | undefined) => (cell ?? []).join(" ").trim();
const score = (s: string | undefined) => { const n = Number((s ?? "").trim()); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null; };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "01.07.26" or "1/7/2026" → that day (UTC midday, so it shows the same date everywhere). */
export function ukDate(s: string | null | undefined): Date | null {
  const m = /(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/.exec(s ?? "");
  if (!m) return null;
  const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]), mo = Number(m[2]), d = Number(m[1]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return new Date(Date.UTC(y, mo - 1, d, 12));
}
/** "Review Date: January 2027" → 1 January 2027. */
export function reviewFromFooter(text: string): Date | null {
  const m = /Review\s*Date:?\s*([A-Za-z]{3,9})\.?\s*(20\d\d)/i.exec(text.replace(/\s+/g, " "));
  if (!m) return null;
  const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
  return mo < 0 ? null : new Date(Date.UTC(Number(m[2]), mo, 1, 12));
}
function affectedFrom(row: string[][]): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (let i = 0; i < row.length - 1; i++) {
    const label = flat(row[i]).toLowerCase(), v = flat(row[i + 1]).toUpperCase();
    const key = /employee|staff/.test(label) ? "employees" : /contractor/.test(label) ? "contractors" : /public/.test(label) ? "public" : /visitor/.test(label) ? "visitors" : /pregnan/.test(label) ? "pregnant" : /young/.test(label) ? "young" : null;
    if (key && (v === "Y" || v === "YES")) out[key] = true;
    else if (key && (v === "N" || v === "NO")) out[key] = false;
  }
  return out;
}

/** Reads document.xml (and the footer's text for the review date). Throws if it isn't the template. */
export function parseRamsXml(documentXml: string, footerText = "", fileName = ""): ImportedRa {
  const tables = tablesOf(documentXml);
  const rows = tables.flat();
  const find = (re: RegExp) => rows.findIndex(r => re.test(flat(r[0])));
  const all = rows.map(r => r.map(flat).join(" ")).join(" ");
  const refM = /TWS\s*-?\s*(\d{1,3})\s*\.\s*(\d{1,2})/.exec(all) ?? /^(\d{1,3})\s/.exec(fileName);
  const ref = refM ? `TWS ${refM[1].padStart(2, "0")}.${(refM[2] ?? "01").padStart(2, "0")}` : null;

  const act = rows[find(/^Activity\s*\/?\s*Operation/i)];
  if (!act) throw new Error("This isn't a risk assessment in the TWS layout (no Activity/Operation line)");
  const title = flat(act[1]);
  if (!title) throw new Error("The activity has no name");
  const location = flat(act[3]) || null;
  const di = find(/^Description of activit/i);
  const description = di >= 0 ? rows[di + 1]?.map(c => c.join("\n")).join("\n").trim() || null : null;
  const wi = find(/^Who is affected/i);
  const affected = wi >= 0 && rows[wi + 1] ? affectedFrom(rows[wi + 1]) : {};
  const bi = rows.findIndex(r => /^Before Precautions/i.test(flat(r[0])));
  const ai = rows.findIndex(r => /^After Precautions/i.test(flat(r[0])));
  const before = rows[bi], after = rows[ai];
  const pi = find(/^Recommended precautions/i);
  const controls = pi >= 0 ? (rows[pi + 1] ?? []).flat().join("\n").trim() || null : null;
  const fi = find(/^Details of further action/i);
  const fRow = fi >= 0 ? rows[fi + 1] ?? [] : [];
  const timescale = flat(fRow[fRow.length - 1]);
  const actions = fRow.length > 1 ? fRow.slice(0, -1).flat() : [];
  const furtherAction = [...actions, timescale ? (/review/i.test(timescale) ? timescale : `Review: ${timescale}`) : ""].filter(Boolean).join("\n") || null;
  const hazards = (before?.[1] ?? after?.[1] ?? []).join("\n").trim();

  const signRow = rows.find(r => /^Assessed by/i.test(flat(r[0])));
  const counterRow = rows.find(r => /Counter\s*Signed/i.test(r.map(flat).join(" ")) && !/^Assessed by/i.test(flat(r[0])));
  const cell = (r: string[][] | undefined, label: RegExp) => { if (!r) return null; const i = r.findIndex(c => label.test(flat(c))); return i >= 0 ? flat(r[i + 1]) || null : null; };
  return {
    ref, title, location, description, affected,
    hazard: { hazard: hazards || title, likelihood: score(flat(before?.[2])), severity: score(flat(before?.[3])), controls, furtherAction, revisedLikelihood: score(flat(after?.[2])), revisedSeverity: score(flat(after?.[3])) },
    assessedName: cell(signRow, /^Assessed by/i), assessedPosition: cell(signRow, /^Position/i), assessedAt: ukDate(cell(signRow, /^Date/i)),
    counterName: cell(counterRow, /Counter\s*Signed/i), counterAt: ukDate(cell(counterRow, /^Date/i)),
    reviewDue: reviewFromFooter(footerText),
  };
}

export async function parseRamsDocx(buf: Buffer | Uint8Array, fileName = ""): Promise<ImportedRa> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(buf); } catch { throw new Error("Not a Word (.docx) file"); }
  const doc = await zip.file("word/document.xml")?.async("string");
  if (!doc) throw new Error("Not a Word (.docx) file");
  const footers = await Promise.all(Object.keys(zip.files).filter(n => /^word\/footer\d*\.xml$/.test(n)).map(n => zip.file(n)!.async("string")));
  const footerText = footers.map(x => (x.match(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g) ?? []).map(t => unesc(t.replace(/<[^>]+>/g, ""))).join("")).join(" ");
  return parseRamsXml(doc, footerText, fileName);
}
