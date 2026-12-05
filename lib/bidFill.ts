// Filling in a buyer's Word or Excel form with our answers (tenders and bids, stage 4). Kept apart
// from lib/bidForms.ts so the tests can run it directly (round 4 audit).
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { labelKey, parseAnchor } from "./bidFormsCore.ts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cellText = (xml: string) => [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(m => m[1]).join("").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** A cell that's there to be filled in: empty, a [placeholder] or a line of underscores. */
export const blankCell = (text: string) => { const t = text.trim(); return !t || /^\[.*\]$/.test(t) || /^_+$/.test(t); };

/** Put a value in a Word table cell, keeping the cell's own settings and first paragraph's style. */
function setCell(tc: string, value: string) {
  const open = tc.match(/^<w:tc(?:\s[^>]*)?>/)?.[0] ?? "<w:tc>";
  const tcPr = tc.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/)?.[0] ?? "";
  const pPr = tc.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
  const runs = value.split("\n").map((line, i) => `${i ? "<w:br/>" : ""}<w:t xml:space="preserve">${esc(line)}</w:t>`).join("");
  return `${open}${tcPr}<w:p>${pPr}<w:r>${runs}</w:r></w:p></w:tc>`;
}

/**
 * Fill a Word form: for each field, find the table row whose cell matches its label and put the
 * value in the next cell along. Only empty cells (or [placeholders]) are filled.
 */
export async function fillWord(buf: Buffer, fields: { label: string; value: string }[]) {
  const zip = await JSZip.loadAsync(buf);
  const file = zip.file("word/document.xml");
  if (!file) throw new Error("not a Word document");
  let xml = await file.async("string");
  const want = new Map(fields.filter(f => f.value.trim()).map(f => [labelKey(f.label), f.value]));
  const placed = new Set<string>();
  xml = xml.replace(/<w:tr[ >][\s\S]*?<\/w:tr>/g, row => {
    const found = [...row.matchAll(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g)];
    const cells = found.map(m => m[0]);
    if (cells.length < 2) return row;
    const fill = new Map<number, string>();
    for (let i = 0; i < cells.length - 1; i++) {
      const k = labelKey(cellText(cells[i]));
      if (!k || k.length < 3 || placed.has(k) || !want.has(k)) continue;
      if (!blankCell(cellText(cells[i + 1]))) continue;
      fill.set(i + 1, setCell(cells[i + 1], want.get(k)!));
      placed.add(k);
      i++;
    }
    if (!fill.size) return row;
    // Rebuilt by position, so the answer lands in the cell beside its label even when the row has
    // other empty cells exactly like it (round 4 audit)
    let out = "", at = 0;
    found.forEach((m, i) => { out += row.slice(at, m.index!) + (fill.get(i) ?? m[0]); at = m.index! + m[0].length; });
    return out + row.slice(at);
  });
  zip.file("word/document.xml", xml);
  return { buffer: await zip.generateAsync({ type: "nodebuffer" }), placed: placed.size, missed: want.size - placed.size };
}

/** Fill an Excel form: into each field's cell, or else the empty cell to the right of its label. */
export async function fillExcel(buf: Buffer, fields: { label: string; value: string; anchor: string | null }[]) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  let placed = 0, missed = 0;
  for (const f of fields) {
    if (!f.value.trim()) continue;
    const a = parseAnchor(f.anchor);
    if (a) {
      // The sheet it names (a plain C7 means the first sheet), never another one when that name isn't
      // there, and never over something already written: otherwise look for the label (round 4 audit)
      const ws = a.sheet ? wb.getWorksheet(a.sheet) : wb.worksheets[0];
      if (ws && blankCell(String(ws.getCell(a.cell).text ?? ""))) { ws.getCell(a.cell).value = f.value; placed++; continue; }
    }
    const k = labelKey(f.label);
    let done = false;
    for (const ws of wb.worksheets) {
      ws.eachRow(row => {
        if (done) return;
        row.eachCell((cell, col) => {
          if (done || labelKey(String(cell.text ?? "")) !== k) return;
          const next = row.getCell(col + 1);
          if (!blankCell(String(next.text ?? ""))) return;
          next.value = f.value;
          done = true;
        });
      });
      if (done) break;
    }
    if (done) placed++; else missed++;
  }
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), placed, missed };
}
