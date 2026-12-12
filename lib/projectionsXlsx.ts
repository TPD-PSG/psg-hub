// Finance › Projections (12 Dec 2026): an .xlsx projections workbook turned into plain grids for
// lib/projectionsCore. Formulas count as the figure Excel last worked out (saved in the file).
import ExcelJS from "exceljs";
import type { Cell, Grid } from "./projectionsCore.ts";

function cellValue(v: ExcelJS.CellValue): Cell {
  if (v == null) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if ("result" in v) return cellValue((v as { result?: ExcelJS.CellValue }).result ?? null);
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map(t => t.text).join("");
    if ("text" in v) return String((v as { text: unknown }).text ?? "");
    if ("error" in v) return null;
  }
  return null;
}

/** Each sheet (hidden ones too) as rows of cell values, column A first. */
export async function workbookGrids(buf: Buffer): Promise<{ name: string; grid: Grid }[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb.worksheets.map(ws => {
    const grid: Grid = [];
    const rows = Math.min(ws.rowCount, 2000), cols = Math.min(ws.columnCount, 200);
    for (let r = 1; r <= rows; r++) {
      const row = ws.getRow(r), out: Cell[] = [];
      for (let c = 1; c <= cols; c++) out.push(cellValue(row.getCell(c).value));
      grid.push(out);
    }
    return { name: ws.name, grid };
  });
}
