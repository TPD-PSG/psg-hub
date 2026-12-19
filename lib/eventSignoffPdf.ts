// Events stage 2.4 (19 Dec 2026): the event's sign-off pack for the SAG or venue as one PDF, made in the browser:
// a cover (the event, where and when, who's running it, the H&S sign-off), a contents page, the event management
// plan, numbers per day, licences and dates, the booked suppliers' certificates, the site plans (sent alongside),
// then every risk assessment and method statement from the H&S pack, each in the group layout.
import jsPDF from "jspdf";
import { autoTable, fetchLogoAsset, pdfSafe } from "@/lib/exports";
import { drawBandLogos, showLogoAsset } from "@/lib/hsPdfLogo";
import { buildRaPdf } from "@/lib/hsRaPdf";
import { buildMsPdf } from "@/lib/hsMsPdf";
import type { PackExport } from "@/lib/hsPackParts";
import type { SignoffExport } from "@/lib/eventSignoff";

const W = 210, H = 297, M = 14;
const BLUE: [number, number, number] = [31, 78, 160];
const dmy = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { timeZone: "Europe/London" }) : "");
const pageCount = (doc: jsPDF) => (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();

export async function buildSignoffPdf(x: SignoffExport, hs: PackExport | null): Promise<jsPDF> {
  const e = x.event;
  const [logo, showLogo] = await Promise.all([fetchLogoAsset(), showLogoAsset(hs?.showLogoUrl ?? null)]);
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const lastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40;
  const band = () => {
    doc.setFillColor(197, 217, 241); doc.rect(0, 0, W, 18, "F");
    doc.setTextColor(20, 30, 60); doc.setFont("helvetica", "bolditalic"); doc.setFontSize(14); doc.text(e.name, M, 9);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text("Production Solutions Group · event sign-off pack", M, 14.5);
    drawBandLogos(doc, logo, showLogo, W - M, 2.5, 13, 40);
    doc.setTextColor(0, 0, 0);
  };
  const base = { theme: "grid" as const, margin: { left: M, right: M, top: 26, bottom: 16 }, rowPageBreak: "avoid" as const, didDrawPage: () => band(), styles: { fontSize: 9, cellPadding: 2, lineColor: [150, 150, 160] as [number, number, number], lineWidth: 0.2, textColor: [0, 0, 0] as [number, number, number] }, headStyles: { fillColor: [237, 241, 249] as [number, number, number], textColor: [0, 0, 0] as [number, number, number], fontStyle: "bold" as const } };
  const heading = (t: string, y: number) => {
    if (y > H - 40) { doc.addPage("a4", "portrait"); band(); y = 30; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...BLUE); doc.text(t, M, y); doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal"); return y + 3;
  };
  const parts: { what: string; page: number }[] = [];
  const own: number[] = [];

  // ── Cover ──
  band(); own.push(1);
  doc.setFont("helvetica", "bold"); doc.setFontSize(22); doc.setTextColor(...BLUE); doc.text("Event sign-off pack", M, 36);
  doc.setFontSize(11); doc.setTextColor(60, 60, 70); doc.setFont("helvetica", "normal");
  doc.text(doc.splitTextToSize(`For the Safety Advisory Group or venue: the event management plan, risk assessments, method statements, plans, supplier certificates and licences.`, W - 2 * M) as string[], M, 44);
  let y = heading("The event", 58);
  autoTable(doc, { ...base, startY: y, body: [
    ["Event", `${e.name} (${e.type})`], ["Where", e.place ?? ""], ["When", e.dates], ["Client", [e.client, e.contact].filter(Boolean).join(" · ")],
    ["Run by", `Production Solutions Group${e.lead ? ` · events lead ${e.lead}` : ""}`], ["Capacity", e.capacity != null ? String(e.capacity) : (x.numbers.capacity != null ? String(x.numbers.capacity) : "")],
  ], columnStyles: { 0: { cellWidth: 40, fontStyle: "bold" } } });
  y = lastY() + 8;
  y = heading("H&S sign-off", y);
  const p = hs?.pack;
  autoTable(doc, { ...base, startY: y, head: [["", "Name", "Date"]], body: p ? [
    ["Written by", p.writtenName ?? "", dmy(p.writtenAt as unknown as string)],
    ["Reviewed by PSG's competent person", [p.reviewedName, p.competentQual].filter(Boolean).join(", "), dmy(p.reviewedAt as unknown as string)],
    ["Countersigned by a director", p.counterName ?? "", dmy(p.counterAt as unknown as string)],
  ] : [["No H&S pack yet", "", ""]], columnStyles: { 0: { cellWidth: 62, fontStyle: "bold" }, 2: { cellWidth: 26 } } });
  y = lastY() + 6;
  if (!x.pack?.countersigned) { doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(180, 40, 40); doc.text("DRAFT: the H&S pack isn't countersigned by a director yet.", M, y); doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal"); }

  // ── Contents (filled in at the end) ──
  doc.addPage("a4", "portrait"); band();
  const contentsPage = pageCount(doc); own.push(contentsPage);

  // ── The plan, numbers, licences, certificates, site plans ──
  doc.addPage("a4", "portrait"); band();
  parts.push({ what: "Event management plan", page: pageCount(doc) });
  y = heading("Event management plan", 30);
  autoTable(doc, { ...base, startY: y, head: [["Part", "Where it's up to", "Note"]], body: x.emp.map(r => [r.title, r.status, r.note]), columnStyles: { 1: { cellWidth: 52 } } });
  y = lastY() + 8;
  parts.push({ what: "Numbers per day", page: pageCount(doc) });
  y = heading("Numbers per day", y);
  const n = x.numbers, num = (v: number | null) => (v != null ? String(v) : "To set");
  autoTable(doc, { ...base, startY: y, body: [["Capacity", num(n.capacity)], ["Medical (per assessment)", num(n.medical)], ["Security (SIA)", num(n.security)], ["Stewards", num(n.stewards)], ...(n.notes ? [["Notes", n.notes]] : [])], columnStyles: { 0: { cellWidth: 60, fontStyle: "bold" } } });
  y = lastY() + 8;
  parts.push({ what: "Licences and dates", page: pageCount(doc) });
  y = heading("Licences and dates", y);
  autoTable(doc, { ...base, startY: y, head: [["What", "Date", "Status", "Reference"]], body: x.licences.length ? x.licences.map(l => [l.what, l.when, l.status, l.reference ?? ""]) : [["None listed", "", "", ""]] });
  y = lastY() + 8;
  parts.push({ what: "Supplier certificates", page: pageCount(doc) });
  y = heading("Supplier certificates", y);
  autoTable(doc, { ...base, startY: y, head: [["Supplier", "Certificate", "Reference", "Received", "Expires"]], body: x.certificates.length ? x.certificates.map(c => [`${c.supplier}\n${c.what}`, `${c.certificate}${c.wind ? ` (wind limit ${c.wind} mph)` : ""}`, c.reference ?? "", c.received === "On file" ? "On file" : c.received ? dmy(c.received) : "Missing", dmy(c.expires)]) : [["No suppliers booked yet", "", "", "", ""]], styles: { ...base.styles, fontSize: 8.5 } });
  y = lastY() + 4;
  if (x.wind) { doc.setFontSize(9); doc.text(`Weather plan: work at height and structures stop above the lowest wind limit, ${x.wind.mph} mph gusts (${x.wind.supplier}).`, M, y + 4); y += 8; }
  y = heading("Site plans and drawings", y + 6);
  doc.setFontSize(9);
  const planText = x.sitePlans.length ? `Sent with this pack as separate files: ${x.sitePlans.map(s => s.name).join("; ")}.` : "No site plans in the event's Documents yet.";
  doc.text(doc.splitTextToSize(planText, W - 2 * M) as string[], M, y + 3);
  parts.push({ what: "Site plans and drawings", page: pageCount(doc) });

  // ── The H&S pack's risk assessments and method statements ──
  if (hs) {
    for (const ph of hs.phases) {
      const ras = hs.ras.filter(r => r.ra.phase === ph.key);
      if (!ras.length) continue;
      const at = pageCount(doc) + 1;
      for (const r of ras) await buildRaPdf(r, { doc, logo, showLogo });
      parts.push({ what: `Risk assessments, ${ph.label.toLowerCase()}: ${ras.map(r => r.ra.ref).join(", ")}`, page: at });
    }
    for (const m of hs.methods) { const at = pageCount(doc) + 1; await buildMsPdf(m, e.name, { doc, logo, showLogo }); parts.push({ what: `Method statement ${m.ms.number}: ${m.ms.title}`, page: at }); }
  }
  const lastOwn = parts.find(t => t.what === "Site plans and drawings")!.page;
  for (let i = 3; i <= lastOwn; i++) own.push(i);

  doc.setPage(contentsPage);
  const cy = heading("Contents", 28);
  autoTable(doc, { ...base, didDrawPage: undefined, startY: cy, head: [["", "Page"]], body: parts.map(t => [t.what, String(t.page)]), columnStyles: { 1: { cellWidth: 18, halign: "right" } }, styles: { ...base.styles, fontSize: 8.5 } });

  for (const i of own) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(90, 90, 100);
    doc.text(`Production Solutions Group · Exported from PSG Hub ${dmy(new Date().toISOString())}`, M, H - 7);
    doc.text(`Page ${i} of ${pageCount(doc)}`, W - M, H - 7, { align: "right" });
  }
  doc.setTextColor(0, 0, 0);
  doc.setPage(pageCount(doc));
  return doc;
}
