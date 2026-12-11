// Group H&S import (11 Dec 2026): read PSG's Excel RAMS workbook (GENERIC PRODUCTION RAs, a show's
// RAMS workbook) into risk assessments. One sheet per assessment, in PSG's template: the title by the
// score matrix, LOCATION:, who is affected (YES / NO), Description of Activity, then the hazard table
// (Hazard, Possible Effects / Harm, Likelihood, Severity, controls, further action, revised scores) down
// to "Assessed by:". The MASTER and TEMPLATE sheets, and any sheet with no hazards, are left out.
// Nothing is made up: anything blank or left as the template's words stays blank.
import ExcelJS from "exceljs";
import { blankish, scoreOf, splitNumber, type ImportedHazard, type ImportedRa } from "./hsRaImportCore.ts";

type Cell = string | number | Date | null;

function valueOf(v: ExcelJS.CellValue): Cell {
  if (v == null) return null;
  if (v instanceof Date) return v;
  if (typeof v === "number") return v;
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "YES" : "NO";
  if (typeof v === "object") {
    if ("richText" in v && Array.isArray(v.richText)) return v.richText.map(t => t.text).join("");
    if ("error" in v) return null;
    if ("result" in v) { const r = (v as { result?: unknown }).result; return r instanceof Date || typeof r === "number" || typeof r === "string" ? r : null; }
    if ("text" in v && typeof (v as { text?: unknown }).text === "string") return (v as { text: string }).text; // hyperlink
  }
  return null;
}
const txt = (c: Cell | undefined) => (c == null ? "" : c instanceof Date ? "" : String(c)).replace(/\r/g, "").trim();
const one = (c: Cell | undefined) => txt(c).replace(/\s+/g, " ");

/** The sheet as rows of cell values (1-based columns kept at their index; merged cells repeat their value). */
function grid(ws: ExcelJS.Worksheet): Cell[][] {
  const rows: Cell[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, r) => {
    const out: Cell[] = [];
    for (let c = 1; c <= Math.min(ws.columnCount, 40); c++) out[c] = valueOf(row.getCell(c).value);
    rows[r] = out;
  });
  return rows;
}
/** The distinct values along a row, left to right (merged cells counted once). */
function distinct(row: Cell[] | undefined): Cell[] {
  const out: Cell[] = [];
  for (const c of row ?? []) { if (c == null || txt(c) === "" && !(c instanceof Date)) continue; const last = out[out.length - 1]; if (last !== undefined && (last instanceof Date && c instanceof Date ? +last === +c : last === c)) continue; out.push(c); }
  return out;
}

const AFFECTED_RE: [RegExp, string][] = [[/employee|staff/i, "employees"], [/contractor/i, "contractors"], [/public/i, "public"], [/visitor/i, "visitors"], [/pregnan/i, "pregnant"], [/young/i, "young"]];

/** One sheet → one risk assessment, or why it was left out. */
export function readRaSheet(name: string, rows: Cell[][]): { ra: ImportedRa } | { skip: string } {
  if (/^(master|template)$/i.test(name.trim())) return { skip: "The workbook's own setup sheet" };
  const firstCol = (r: number) => one(rows[r]?.[1]);
  const rowWhere = (re: RegExp, from = 1) => { for (let r = from; r < rows.length; r++) if (rows[r] && re.test(firstCol(r))) return r; return -1; };

  // The title sits left of the score matrix header ("In Mi Mo Ma Ca").
  let titleRow = -1;
  for (let r = 1; r < rows.length && titleRow < 0; r++) if ((rows[r] ?? []).some(c => one(c) === "In") && (rows[r] ?? []).some(c => one(c) === "Ca")) titleRow = r;
  const headRow = rowWhere(/^Hazard$/i);
  if (titleRow < 0 || headRow < 0) return { skip: "Not in PSG's risk assessment layout" };
  const rawTitle = firstCol(titleRow);
  const { number, title } = splitNumber(rawTitle);
  if (!blankish(title) || /\btemplate\b/i.test(rawTitle)) return { skip: "The blank template" };

  const locRow = rowWhere(/^LOCATION\s*:/i);
  const location = locRow > 0 ? blankish(firstCol(locRow).replace(/^LOCATION\s*:\s*/i, "")) : null;

  const affected: Record<string, boolean> = {};
  for (let r = titleRow; r < headRow; r++) {
    const vals = distinct(rows[r]).map(one);
    for (let i = 0; i < vals.length - 1; i++) {
      const hit = AFFECTED_RE.find(([re]) => re.test(vals[i]));
      const yn = vals[vals.length - 1].toUpperCase();
      if (hit && (yn === "YES" || yn === "Y")) affected[hit[1]] = true;
      else if (hit && (yn === "NO" || yn === "N")) affected[hit[1]] = false;
    }
  }

  const descRow = rowWhere(/^Description of Activit/i);
  let description: string | null = null;
  if (descRow > 0) {
    const inline = firstCol(descRow).replace(/^Description of Activit(y|ies)\s*:?\s*/i, "");
    description = blankish(inline) ?? blankish(txt(distinct(rows[descRow + 1])[0]));
  }

  // Columns by their header (first column each heading covers).
  const head = rows[headRow] ?? [];
  const col = (re: RegExp, not?: RegExp) => { for (let c = 1; c < head.length; c++) { const h = one(head[c]); if (re.test(h) && !(not && not.test(h))) return c; } return -1; };
  const C = {
    hazard: col(/^Hazard/i), effects: col(/Effects|Harm/i), l: col(/^Likelihood/i), s: col(/^Severity/i),
    controls: col(/Control Measures$/i, /prior|rating/i), further: col(/Further action/i),
    rl: col(/Revised Likelihood/i), rs: col(/Revised Severity/i),
  };
  if (C.hazard < 0 || C.l < 0 || C.s < 0) return { skip: "The hazard table's headings aren't PSG's" };

  const endRow = rowWhere(/^Assessed by/i, headRow + 1);
  const hazards: ImportedHazard[] = [];
  for (let r = headRow + 1; r < (endRow > 0 ? endRow : rows.length); r++) {
    const row = rows[r]; if (!row) continue;
    const get = (c: number) => (c > 0 ? row[c] : null);
    const hazard = blankish(txt(get(C.hazard)));
    const controls = blankish(txt(get(C.controls)));
    const further = blankish(txt(get(C.further)));
    if (!hazard && !controls) continue;
    if (!hazard && hazards.length) { // a carried-on row: more controls for the hazard above
      const h = hazards[hazards.length - 1];
      if (controls) h.controls = [h.controls, controls].filter(Boolean).join("\n");
      if (further && further !== h.furtherAction) h.furtherAction = [h.furtherAction, further].filter(Boolean).join("\n");
      continue;
    }
    hazards.push({
      hazard: hazard ?? "", effects: blankish(txt(get(C.effects))),
      likelihood: scoreOf(get(C.l)), severity: scoreOf(get(C.s)),
      controls, furtherAction: further,
      revisedLikelihood: scoreOf(get(C.rl)), revisedSeverity: scoreOf(get(C.rs)),
    });
  }
  if (!hazards.length) return { skip: "No hazards filled in" };

  let assessedName: string | null = null, assessedPosition: string | null = null, assessedAt: string | null = null;
  if (endRow > 0) {
    const vals = distinct(rows[endRow]);
    const after = (re: RegExp) => { const i = vals.findIndex(v => re.test(one(v))); return i >= 0 ? vals[i + 1] : undefined; };
    assessedName = blankish(one(after(/^Assessed by/i)));
    assessedPosition = blankish(one(after(/^Position/i)));
    const d = after(/^Date/i);
    if (d instanceof Date && d.getUTCFullYear() >= 2000) assessedAt = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12)).toISOString();
    if (assessedName && /^(signed|position|date)\b/i.test(assessedName)) assessedName = null;
  }

  return { ra: { source: name.trim(), number, title: title.slice(0, 160), location, description, affected, hazards, assessedName, assessedPosition, assessedAt } };
}

export type WorkbookRead = { show: string | null; venue: string | null; ras: ImportedRa[]; skipped: { source: string; reason: string }[] };

/** Read the whole workbook. Throws if it isn't an Excel file. */
export async function readRaWorkbook(buf: Buffer | Uint8Array | ArrayBuffer): Promise<WorkbookRead> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as ArrayBuffer); } catch { throw new Error("Not an Excel (.xlsx) file"); }
  let show: string | null = null, venue: string | null = null;
  const master = wb.worksheets.find(w => /^master$/i.test(w.name.trim()));
  if (master) {
    for (const row of grid(master)) {
      const v = distinct(row);
      if (/^Show Name/i.test(one(v[0]))) show = blankish(one(v[1]));
      if (/^Venue Name/i.test(one(v[0]))) venue = blankish(one(v[1]));
    }
  }
  const ras: ImportedRa[] = [], skipped: { source: string; reason: string }[] = [];
  for (const ws of wb.worksheets.slice(0, 120)) {
    if (ws.state && ws.state !== "visible") continue;
    const r = readRaSheet(ws.name, grid(ws));
    if ("ra" in r) ras.push(r.ra);
    else if (!/^(master|template)$/i.test(ws.name.trim())) skipped.push({ source: ws.name.trim(), reason: r.skip });
  }
  return { show, venue, ras, skipped };
}
