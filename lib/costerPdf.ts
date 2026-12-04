// A staffing coster as a PDF (3 Dec 2026), laid out like PSG's spreadsheet: landscape, PSG
// letterhead (on every page, 5 Dec 2026), the production and PM, the notes (travel, hotels), then name / position / PLI / rate,
// a column per day (label, weekday, date), days and total for each row, departments as headings,
// and the grand total. Signed-off costers say who signed them off and when.
import { basePDF, autoTable, addFooters, drawHeaderBar, fetchLogoAsset } from "@/lib/exports";
import { costerTotals, type CosterContent } from "@/lib/staffingCoster";

export type CosterForPdf = {
  name: string; status: string; decidedAt?: string | null; decidedBy?: string | null;
  production: { name: string; productionManager: string | null; logoUrl?: string | null } | null;
  content: CosterContent;
  /** Name and PLI for rows picked from the crew list (the producer's copy has names only) */
  crew?: Record<string, { name: string; pli?: string }>;
};

const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number) => (Number.isInteger(n) ? String(n) : String(n));
const WD = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const dayParts = (d: string | null) => (d ? { wd: WD[new Date(`${d}T00:00:00Z`).getUTCDay()], date: `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` } : { wd: "", date: "" });

export async function downloadCosterPDF(c: CosterForPdf, filename?: string) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), c.production?.logoUrl ? fetchLogoAsset(c.production.logoUrl) : Promise.resolve(null)]);
  const prodName = c.production?.name ?? "";
  const title = `Staffing costs: ${prodName}`;
  const doc = basePDF(title, `${c.name}${c.production?.productionManager ? ` · Production Manager: ${c.production.productionManager}` : ""}`, logo, prodLogo ?? undefined);
  let y = 32;
  doc.setFontSize(8);
  doc.setTextColor(60, 60, 60);
  if (c.status === "signed_off" && c.decidedBy) {
    doc.setFont("helvetica", "bold");
    doc.text(`Signed off by ${c.decidedBy}${c.decidedAt ? ` on ${new Date(c.decidedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}`, 10, y);
    doc.setFont("helvetica", "normal");
    y += 4;
  }
  for (const line of (c.content.notes ?? "").split("\n").filter(Boolean)) { doc.text(line, 10, y); y += 3.6; }
  const { content } = c;
  const t = costerTotals(content);
  const byRow = new Map(t.rows.map(r => [r.id, r]));
  const fixed = ["Name", "Position", "PLI?", "Rate"];
  // Landscape A4: 277mm between the margins. Name, position, PLI and rate take 95mm; days and total
  // 30mm. The days share what's left (at least 8mm each); more days than fit carry on to the next
  // page, with the names, days and totals repeated so every page is laid out the same.
  const FIXED_W = 95, END_W = 30, AREA = 277 - FIXED_W, MIN_DAY = 8;
  const perPage = Math.max(1, Math.floor((AREA - END_W) / MIN_DAY));
  const parts = Math.max(1, Math.ceil(content.days.length / perPage));
  const size = Math.ceil(content.days.length / parts) || 0;
  const chunks = parts === 1 ? [content.days] : Array.from({ length: parts }, (_, k) => content.days.slice(k * size, (k + 1) * size));
  const nameOf = (r: CosterContent["rows"][number]) => (r.crewId ? c.crew?.[String(r.crewId)]?.name : null) ?? r.name ?? "";
  const pliOf = (r: CosterContent["rows"][number]) => { const p = r.crewId ? c.crew?.[String(r.crewId)] : null; return p?.pli === "yes" ? "Yes" : p?.pli === "expires" ? "Lapses" : p ? "No" : ""; };
  type Cell = string | { content: string; colSpan?: number; styles?: Record<string, unknown> };
  chunks.forEach((days, k) => {
    const width = fixed.length + days.length + 2;
    // The days fill the page, so every page's table is the full width (pages are split evenly)
    const dayW = Math.min(18, (AREA - END_W) / Math.max(days.length, 1));
    const small = dayW < 11;
    if (k > 0) {
      doc.addPage();
      doc.setFontSize(9); doc.setTextColor(60, 60, 60); doc.setFont("helvetica", "bold");
      doc.text(`${c.name} (continued, days ${k * size + 1} to ${k * size + days.length} of ${content.days.length})`, 10, 27);
      doc.setFont("helvetica", "normal");
      y = 29;
    }
    const head = [
      [...fixed.map(() => ""), ...days.map(d => d.label.toUpperCase()), "", ""],
      [...fixed.map(() => ""), ...days.map(d => dayParts(d.date).wd), "", ""],
      [...fixed, ...days.map(d => (small ? dayParts(d.date).date.slice(0, 5) : dayParts(d.date).date)), "Days", "Total"],
    ];
    const body: Cell[][] = [];
    for (const dept of content.departments) {
      const rows = content.rows.filter(r => r.deptId === dept.id);
      if (!rows.length) continue;
      body.push([{ content: `${dept.name.toUpperCase()}${dept.code ? `  ·  ${dept.code}` : ""}`, colSpan: width, styles: { fontStyle: "bold", fillColor: [234, 237, 246] } }]);
      for (const r of rows) {
        const tr = byRow.get(r.id)!;
        body.push([
          nameOf(r), r.position, pliOf(r), r.rate == null ? "" : money(r.rate),
          ...days.map(d => (r.days[d.id] ? num(r.days[d.id]) : "")),
          num(tr.days), tr.total ? money(tr.total) : "-",
        ]);
      }
      const dt = t.departments.find(x => x.id === dept.id)!;
      body.push([{ content: `${dept.name} total`, colSpan: width - 2, styles: { halign: "right", fontStyle: "bold" } }, num(dt.days), money(dt.total)]);
    }
    body.push([{ content: "TOTAL (ex VAT)", colSpan: width - 2, styles: { halign: "right", fontStyle: "bold" } }, num(t.days), { content: money(t.total), styles: { fontStyle: "bold" } }]);
    const dayCols = Object.fromEntries(days.map((_, i) => [fixed.length + i, { halign: "center" as const, cellWidth: dayW }]));
    autoTable(doc, {
      startY: y + 2, head, body,
      styles: { fontSize: small ? 5.5 : 7, cellPadding: small ? 0.8 : 1.2, lineColor: [210, 214, 224], lineWidth: 0.1, overflow: "linebreak" },
      headStyles: { fillColor: [10, 25, 65], halign: "center", fontSize: small ? 5 : 6.5 },
      columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 40 }, 2: { cellWidth: 10, halign: "center" }, 3: { cellWidth: 15, halign: "right" }, ...dayCols, [width - 2]: { halign: "center", cellWidth: 10 }, [width - 1]: { halign: "right", cellWidth: 20 } },
      // Rows that run on to another page start below the header bar
      margin: { left: 10, right: 10, top: 26, bottom: 14 },
    });
  });
  // The same header bar on every page
  const pages = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  for (let i = 2; i <= pages; i++) { doc.setPage(i); drawHeaderBar(doc, title, logo, prodLogo ?? undefined); }
  addFooters(doc);
  doc.save(filename ?? `staffing-${prodName}-${c.name}`.replace(/[^a-z0-9]+/gi, "-").toLowerCase().replace(/^-|-$/g, "") + ".pdf");
}
