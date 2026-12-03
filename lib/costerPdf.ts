// A staffing coster as a PDF (3 Dec 2026), laid out like PSG's spreadsheet: landscape, PSG
// letterhead, the production and PM, the notes (travel, hotels), then name / position / PLI / rate,
// a column per day (label, weekday, date), days and total for each row, departments as headings,
// and the grand total. Signed-off costers say who signed them off and when.
import { basePDF, autoTable, addFooters, fetchLogoAsset } from "@/lib/exports";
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
  const doc = basePDF(`Staffing costs: ${prodName}`, `${c.name}${c.production?.productionManager ? ` · Production Manager: ${c.production.productionManager}` : ""}`, logo, prodLogo ?? undefined);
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
  const head = [
    [...fixed.map(() => ""), ...content.days.map(d => d.label.toUpperCase()), "", ""],
    [...fixed.map(() => ""), ...content.days.map(d => dayParts(d.date).wd), "", ""],
    [...fixed, ...content.days.map(d => dayParts(d.date).date), "Days", "Total"],
  ];
  const body: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] = [];
  const width = fixed.length + content.days.length + 2;
  for (const dept of content.departments) {
    const rows = content.rows.filter(r => r.deptId === dept.id);
    if (!rows.length) continue;
    body.push([{ content: `${dept.name.toUpperCase()}${dept.code ? `  ·  ${dept.code}` : ""}`, colSpan: width, styles: { fontStyle: "bold", fillColor: [234, 237, 246] } }]);
    for (const r of rows) {
      const person = r.crewId ? c.crew?.[String(r.crewId)] : null;
      const tr = byRow.get(r.id)!;
      body.push([
        person?.name ?? r.name ?? "", r.position, person?.pli === "yes" ? "Yes" : person?.pli === "expires" ? "Lapses" : person ? "No" : "", r.rate == null ? "" : money(r.rate),
        ...content.days.map(d => (r.days[d.id] ? num(r.days[d.id]) : "")), num(tr.days), tr.total ? money(tr.total) : "-",
      ]);
    }
    const dt = t.departments.find(x => x.id === dept.id)!;
    body.push([{ content: `${dept.name} total`, colSpan: width - 2, styles: { halign: "right", fontStyle: "bold" } }, num(dt.days), money(dt.total)]);
  }
  body.push([{ content: "TOTAL (ex VAT)", colSpan: width - 2, styles: { halign: "right", fontStyle: "bold" } }, num(t.days), { content: money(t.total), styles: { fontStyle: "bold" } }]);
  const dayCols = Object.fromEntries(content.days.map((_, i) => [fixed.length + i, { halign: "center" as const, cellWidth: Math.max(9, Math.min(18, 150 / Math.max(content.days.length, 1))) }]));
  autoTable(doc, {
    startY: y + 2, head, body,
    styles: { fontSize: content.days.length > 12 ? 5.5 : 7, cellPadding: 1.2, lineColor: [210, 214, 224], lineWidth: 0.1 },
    headStyles: { fillColor: [10, 25, 65], halign: "center", fontSize: content.days.length > 12 ? 5 : 6.5 },
    columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 42 }, 2: { cellWidth: 10, halign: "center" }, 3: { cellWidth: 16, halign: "right" }, ...dayCols, [width - 2]: { halign: "center", cellWidth: 10 }, [width - 1]: { halign: "right", cellWidth: 20 } },
    margin: { left: 10, right: 10 },
  });
  addFooters(doc);
  doc.save(filename ?? `staffing-${prodName}-${c.name}`.replace(/[^a-z0-9]+/gi, "-").toLowerCase().replace(/^-|-$/g, "") + ".pdf");
}
