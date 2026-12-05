// Crew expenses stage 3 (6 Dec 2026): the expenses sheet for one job number as a PDF, like Crewing's
// Excel sheet: PSG letterhead, the job number and what it's for, then staff member / shift / train /
// mileage / expenses / total / recharge total, and the totals. Approved claims only.
import { basePDF, autoTable, addFooters, fetchLogoAsset } from "@/lib/exports";
import { expenseSheet, type SheetClaim } from "@/lib/crewExpenseSheet";

const gbp = (n: number) => (n ? `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "");

export async function downloadExpenseSheetPDF(g: { project: string | null; for: string | null; items: SheetClaim[] }, rechargePct: number) {
  const sheet = expenseSheet(g.items, rechargePct);
  const logo = await fetchLogoAsset();
  const title = `Staff expenses${g.project ? `: ${g.project}` : ""}`;
  const doc = basePDF(title, [g.for, `Recharge at ${rechargePct}%`].filter(Boolean).join(" · "), logo);
  const R = (s: string, bold = false) => ({ content: s, styles: { halign: "right" as const, fontStyle: bold ? "bold" as const : "normal" as const } });
  autoTable(doc, {
    startY: 32,
    head: [["Staff member", "Shift", R("Train"), "Mileage", R(""), R("Expenses"), R("Total"), R("Recharge total")]] as never,
    body: sheet.rows.map(r => [r.crew, r.shift, R(gbp(r.train)), r.mileageNote, R(gbp(r.mileage)), R(gbp(r.other)), R(gbp(r.total)), R(gbp(r.recharge))]) as never,
    foot: [["Total", "", R(gbp(sheet.totals.train), true), "", R(gbp(sheet.totals.mileage), true), R(gbp(sheet.totals.other), true), R(gbp(sheet.totals.total), true), R(gbp(sheet.totals.recharge), true)]] as never,
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [10, 25, 65] },
    footStyles: { fillColor: [232, 236, 245], textColor: [0, 0, 0] },
    columnStyles: { 0: { cellWidth: 42 }, 1: { cellWidth: 32 }, 3: { cellWidth: 70 } },
    margin: { left: 10, right: 10 },
  });
  addFooters(doc);
  doc.save(`Staff expenses ${g.project ?? "no job number"}.pdf`.replace(/[\\/:*?"<>|]/g, "-"));
}
