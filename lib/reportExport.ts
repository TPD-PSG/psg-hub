// A report table as a CSV (for Excel) or a PDF in PSG's letterhead (Rentals & Crew reports, 3 Dec 2026).
import { basePDF, autoTable, addFooters, fetchLogoAsset } from "@/lib/exports";
import { tableCsv, type ReportTable } from "@/lib/reportCsv";
export type { ReportTable };

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-");

export function downloadCsv(t: ReportTable, file: string) {
  const blob = new Blob(["﻿" + tableCsv(t)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = safeName(`${file}.csv`);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function downloadPdf(t: ReportTable, subtitle: string, file: string, show: (v: string | number | null, col: number) => string) {
  const logo = await fetchLogoAsset();
  const doc = basePDF(t.title, subtitle, logo);
  autoTable(doc, {
    startY: 32,
    head: [t.columns.map(c => c.label)],
    body: t.rows.map(r => r.map((v, i) => show(v, i))),
    foot: t.total ? [t.total.map((v, i) => show(v, i))] : undefined,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [10, 25, 65] },
    footStyles: { fillColor: [230, 234, 245], textColor: [10, 25, 65], fontStyle: "bold" },
    columnStyles: Object.fromEntries(t.columns.map((c, i) => [i, { halign: c.right ? "right" : "left" }])),
    margin: { left: 10, right: 10 },
  });
  addFooters(doc);
  doc.save(safeName(`${file}.pdf`));
}
