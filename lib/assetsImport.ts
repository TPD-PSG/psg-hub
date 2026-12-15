// Assets (15 Dec 2026): read a spreadsheet (Excel .xlsx or CSV) into rows for the bulk import.
import ExcelJS from "exceljs";
import { parseCsv } from "@/lib/storageItemsCore";
import { AssetInputError } from "@/lib/assetsCore";

/** The first sheet with something on it, as rows of cells (dates stay dates). */
export async function readSheet(name: string, buf: Buffer): Promise<unknown[][]> {
  // An .xlsx is a zip (starts "PK"); anything else is read as CSV
  if (/\.csv$/i.test(name) || buf.subarray(0, 2).toString("latin1") !== "PK") {
    return parseCsv(buf.toString("utf8").replace(/^﻿/, ""));
  }
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as unknown as ArrayBuffer); } catch { throw new AssetInputError("Not an Excel (.xlsx) or CSV file"); }
  const ws = wb.worksheets.find(w => w.actualRowCount > 0);
  if (!ws) throw new AssetInputError("The spreadsheet is empty");
  const rows: unknown[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    const cells: unknown[] = [];
    for (let c = 1; c <= ws.columnCount; c++) cells.push(row.getCell(c).value ?? "");
    rows[n - 1] = cells;
  });
  return Array.from(rows, r => r ?? []);
}
