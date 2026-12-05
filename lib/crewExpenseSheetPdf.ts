// Crew expenses stage 3 (6 Dec 2026): the expenses sheet for one job number, laid out like Crewing's
// "STAFF EXPENSES Sheet Template.xlsx": the PSG logo top right, STAFF EXPENSES SHEET, PROJECT and
// PROJECT NUMBER, then a bordered block per person and shift (name in capitals and shift down the
// side; what the train, mileage and expenses were over their amounts; total and recharge total), and
// the recharge grand total at the bottom. As a PDF, or as an Excel copy with the same formulas
// (=SUM(C8:E8), =F7*1.025, mileage as =(179*2)*0.55) for the Expenses folder. Approved claims only.
import jsPDF from "jspdf";
import ExcelJS from "exceljs";
import { autoTable, fetchLogoAsset, pdfSafe, saveXlsx } from "@/lib/exports";
import { expenseSheet, type SheetClaim } from "@/lib/crewExpenseSheet";

type SheetGroup = { project: string | null; for: string | null; items: SheetClaim[] };
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money = (n: number) => (n ? gbp(n) : "£   -");
const fileName = (g: SheetGroup, ext: string) => `STAFF EXPENSES ${g.project ?? "no job number"}${g.for ? ` ${g.for}` : ""}.${ext}`.replace(/[\\/:*?"<>|]/g, "-");

export async function downloadExpenseSheetPDF(g: SheetGroup, rechargePct: number) {
  const sheet = expenseSheet(g.items, rechargePct);
  const logo = await fetchLogoAsset();
  const doc = pdfSafe(new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }));
  const M = 10, W = 297;
  // Logo top right, as on the sheet
  if (logo) {
    const h = 18, w = Math.min(50, h * (logo.w / logo.h));
    doc.addImage(logo.dataUrl, "PNG", W - M - w, 8, w, w / (logo.w / logo.h), undefined, "FAST");
  }
  doc.setFont("helvetica", "bold"); doc.setFontSize(24); doc.setTextColor(0, 0, 0);
  doc.text("STAFF EXPENSES SHEET", W / 2, 20, { align: "center" });
  doc.setFontSize(11);
  doc.text("PROJECT", M, 36); doc.text((g.for ?? "").toUpperCase(), M + 45, 36);
  doc.text("PROJECT NUMBER", M, 43); doc.text(g.project ?? "", M + 45, 43);

  const line = { lineColor: [0, 0, 0] as [number, number, number], lineWidth: 0.3 };
  const mid = { valign: "middle" as const };
  const amt = (n: number) => ({ content: money(n), styles: { fontStyle: "bold" as const, ...mid } });
  const body: unknown[] = [];
  for (const r of sheet.rows) {
    body.push([
      { content: r.crew.toUpperCase(), rowSpan: 2, styles: { fontStyle: "bold", ...mid } },
      { content: r.shift, rowSpan: 2, styles: mid },
      { content: r.trainNote, styles: { fontSize: 9 } }, { content: r.mileageNote, styles: { fontSize: 9 } }, { content: r.otherNote, styles: { fontSize: 9 } },
      { content: money(r.total), rowSpan: 2, styles: { halign: "center", ...mid } },
      { content: money(r.recharge), rowSpan: 2, styles: { halign: "center", fontStyle: "bold", ...mid } },
    ]);
    body.push([amt(r.train), amt(r.mileage), amt(r.other)]);
  }
  autoTable(doc, {
    startY: 52,
    head: [["STAFF MEMBER", "SHIFT", "TRAIN", "MILEAGE", "EXPENSES", "TOTAL", "RECHARGE TOTAL"]],
    body: body as never,
    theme: "grid",
    styles: { fontSize: 10, cellPadding: 2, textColor: [0, 0, 0], ...line },
    headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 11, ...line },
    columnStyles: { 0: { cellWidth: 44 }, 1: { cellWidth: 34 }, 2: { cellWidth: 46 }, 3: { cellWidth: 52 }, 4: { cellWidth: 40 }, 5: { cellWidth: 28 }, 6: { cellWidth: 33 } },
    margin: { left: M, right: M },
  });
  // The recharge grand total, boxed under the last column
  const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  const x = W - M - 33;
  doc.setLineWidth(0.5); doc.rect(x, y, 33, 10);
  doc.setFont("helvetica", "bold"); doc.setFontSize(12);
  doc.text(gbp(sheet.totals.recharge), x + 16.5, y + 6.6, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90, 90, 90);
  doc.text(`Total ${gbp(sheet.totals.total)} + ${rechargePct}% recharge`, x - 3, y + 6.3, { align: "right" });
  doc.save(fileName(g, "pdf"));
}

/** The same sheet as an Excel file, like the template: live formulas, so it can be added to by hand. */
export async function downloadExpenseSheetXLSX(g: SheetGroup, rechargePct: number) {
  const sheet = expenseSheet(g.items, rechargePct);
  const logo = await fetchLogoAsset();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`${g.project ?? "JOB"}`.slice(0, 31), { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = [{ width: 20.7 }, { width: 23.3 }, { width: 29.3 }, { width: 29.3 }, { width: 20 }, { width: 20.8 }, { width: 20.8 }];
  const font = (size: number, bold = false): Partial<ExcelJS.Font> => ({ name: "Aptos Narrow", size, bold });
  const GBP = '_("£"* #,##0.00_);_("£"* \\(#,##0.00\\);_("£"* "-"??_);_(@_)';
  const thin: Partial<ExcelJS.Border> = { style: "thin" }, med: Partial<ExcelJS.Border> = { style: "medium" };
  const box = (cell: ExcelJS.Cell, b: Partial<ExcelJS.Borders>) => { cell.border = { ...cell.border, ...b }; };

  ws.mergeCells("A1:G1");
  Object.assign(ws.getCell("A1"), { value: "STAFF EXPENSES SHEET", font: font(28, true), alignment: { horizontal: "center", vertical: "middle" } });
  ws.getRow(1).height = 40;
  if (logo) {
    const ext = /^data:image\/(jpeg|gif)/.exec(logo.dataUrl)?.[1] as "jpeg" | "gif" | undefined;
    const img = wb.addImage({ base64: logo.dataUrl, extension: ext ?? "png" });
    const h = 50;
    ws.addImage(img, { tl: { col: 5.6, row: 0.1 }, ext: { width: h * (logo.w / logo.h), height: h } });
  }
  for (const [r, k, v] of [[3, "PROJECT", (g.for ?? "").toUpperCase()], [4, "PROJECT NUMBER", g.project ?? ""]] as const) {
    ws.getCell(`A${r}`).value = k; ws.getCell(`B${r}`).value = v;
    ws.getCell(`A${r}`).font = font(12, true); ws.getCell(`B${r}`).font = font(12, true);
    ws.getRow(r).height = 20;
  }
  const heads = ["STAFF MEMBER", "SHIFT", "TRAIN", "MILEAGE", "EXPENSES", "TOTAL", "RECHARGE TOTAL"];
  heads.forEach((h, i) => {
    const c = ws.getRow(6).getCell(i + 1);
    c.value = h; c.font = font(16, true); c.alignment = { vertical: "middle" };
    box(c, { top: med, bottom: med, left: i === 0 ? med : thin, right: i === 6 ? med : thin });
  });
  ws.getRow(6).height = 24;

  let r = 7;
  const firstRow = r;
  for (const s of sheet.rows) {
    const top = ws.getRow(r), amounts = ws.getRow(r + 1);
    top.height = 38; amounts.height = 24;
    for (const col of ["A", "B", "F", "G"]) ws.mergeCells(`${col}${r}:${col}${r + 1}`);
    Object.assign(ws.getCell(`A${r}`), { value: s.crew.toUpperCase(), font: font(12, true), alignment: { horizontal: "left", vertical: "middle" } });
    Object.assign(ws.getCell(`B${r}`), { value: s.shift, font: font(12), alignment: { horizontal: "left", vertical: "middle", wrapText: true } });
    [["C", s.trainNote], ["D", s.mileageNote], ["E", s.otherNote]].forEach(([col, note]) => {
      Object.assign(ws.getCell(`${col}${r}`), { value: note || null, font: font(11), alignment: { vertical: "middle", wrapText: true } });
    });
    const amountCell = (col: string, v: ExcelJS.CellValue) => Object.assign(ws.getCell(`${col}${r + 1}`), { value: v, font: font(12, true), numFmt: GBP, alignment: { vertical: "middle" } });
    amountCell("C", s.train);
    amountCell("D", s.mileageSum && s.mileage ? { formula: s.mileageSum, result: s.mileage } : s.mileage);
    amountCell("E", s.other);
    Object.assign(ws.getCell(`F${r}`), { value: { formula: `SUM(C${r + 1}:E${r + 1})`, result: s.total }, font: font(12), numFmt: GBP, alignment: { horizontal: "center", vertical: "middle" } });
    Object.assign(ws.getCell(`G${r}`), { value: { formula: `F${r}*${1 + rechargePct / 100}`, result: s.recharge }, font: font(12, true), numFmt: GBP, alignment: { horizontal: "center", vertical: "middle" } });
    for (let c = 1; c <= 7; c++) {
      box(ws.getRow(r).getCell(c), { top: med, left: c === 1 ? med : thin, right: c === 7 ? med : thin });
      box(ws.getRow(r + 1).getCell(c), { bottom: med, left: c === 1 ? med : thin, right: c === 7 ? med : thin });
    }
    ws.getRow(r + 2).height = 10; // the gap between people
    r += 3;
  }
  const totalCell = ws.getCell(`G${r}`);
  Object.assign(totalCell, { value: { formula: `SUM(G${firstRow}:G${r - 1})`, result: sheet.totals.recharge }, font: font(20, true), numFmt: GBP, alignment: { vertical: "middle" } });
  box(totalCell, { top: med, bottom: med, left: med, right: med });
  ws.getRow(r).height = 30;
  await saveXlsx(wb, fileName(g, "xlsx"));
}
