// Assets stage 9 (15 Dec 2026): the insurance list for the insurer at renewal: every asset still held, with
// its replacement value. JSON for the page and the PDF, XLSX for download.
import ExcelJS from "exceljs";
import { ASSET_TYPES, type AssetType } from "@/lib/assetsCore";
import { INSURANCE_COLUMNS } from "@/lib/assetCountCore";
import { insuranceList } from "@/lib/assetCare";

export async function insuranceRows(entityId?: number | null) {
  const list = await insuranceList(entityId);
  const rows = list.map(a => ({
    number: a.number, company: a.entity.shortName ?? a.entity.name, type: ASSET_TYPES[a.type as AssetType] ?? a.type, name: a.name,
    makeModel: [a.make, a.model].filter(Boolean).join(" "), serial: a.serial ?? "", location: a.location ?? "", replacementValue: a.replacementValue,
  }));
  return {
    rows,
    total: Math.round(rows.reduce((t, r) => t + (r.replacementValue ?? 0), 0) * 100) / 100,
    missingValue: rows.filter(r => r.replacementValue == null).length,
  };
}

export async function insuranceXlsx(entityId?: number | null, title = "Insurance list") {
  const { rows, total } = await insuranceRows(entityId);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Insurance list");
  ws.addRow([title]).font = { bold: true, size: 14 };
  ws.addRow([`As at ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })} · ${rows.length} items`]);
  ws.addRow([]);
  const head = ws.addRow(INSURANCE_COLUMNS.map(c => c.label));
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.eachCell(c => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B1446" } }; });
  for (const r of rows) ws.addRow(INSURANCE_COLUMNS.map(c => r[c.key] ?? ""));
  const tot = ws.addRow(INSURANCE_COLUMNS.map((c, i) => (i === 0 ? "Total" : c.key === "replacementValue" ? total : "")));
  tot.font = { bold: true };
  const money = INSURANCE_COLUMNS.findIndex(c => c.key === "replacementValue") + 1;
  ws.getColumn(money).numFmt = "£#,##0.00";
  [12, 10, 16, 30, 26, 18, 22, 20].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.views = [{ state: "frozen", ySplit: 4 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
