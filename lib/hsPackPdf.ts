// Group H&S stage 7 part 2 (12 Dec 2026): a show's whole H&S pack as one PDF, made in the browser: a
// cover (the show, who wrote, reviewed and countersigned it, the venues), a contents page, every risk
// assessment by phase (A4 landscape, the group layout), the method statements, the Construction Phase
// Plan(s) and the read-and-signed list. Each part keeps its own layout and page numbers; the contents
// page gives where each starts in the whole file. Sending to a venue uses the same file with only that
// venue's plan.
import jsPDF from "jspdf";
import { autoTable, fetchLogoAsset, pdfSafe } from "@/lib/exports";
import { drawBandLogos, showLogoAsset } from "@/lib/hsPdfLogo";
import { buildRaPdf } from "@/lib/hsRaPdf";
import { buildMsPdf } from "@/lib/hsMsPdf";
import { buildCppPdf } from "@/lib/hsCppPdf";
import { VENUE_RAMS_LABEL } from "@/lib/hsShowCore";
import type { PackExport } from "@/lib/hsPackParts";

const W = 210, H = 297, M = 14;
const BLUE: [number, number, number] = [31, 78, 160];
const dmy = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("en-GB") : "");
const pageCount = (doc: jsPDF) => (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();

/** What goes in (11 Dec): some phases only (e.g. just the rehearsal RAs), with or without the method
 *  statements, CPPs and read list. Left out, everything goes in. */
export type PackPdfOptions = { readList?: boolean; phases?: string[]; methods?: boolean; methodIds?: number[]; cpps?: boolean; cppIds?: number[] };

export async function buildPackPdf(x: PackExport, opts: PackPdfOptions = {}): Promise<jsPDF> {
  const p = x.pack;
  const phases = opts.phases ? x.phases.filter(ph => opts.phases!.includes(ph.key)) : x.phases;
  // Construction Phase Plans: the venues picked (11 Dec), or all / none
  const cppList = opts.cpps === false ? [] : opts.cppIds ? x.cpps.filter(c => opts.cppIds!.includes(c.cpp.id)) : x.cpps;
  const withCpps = cppList.length > 0;
  const venues = opts.cppIds && cppList.length ? x.venues.filter(v => v.cpp && opts.cppIds!.includes(v.cpp.id)) : x.venues;
  // Method statements: the ones picked (e.g. those for the phases ticked), or all / none
  const msList = opts.methods === false ? [] : opts.methodIds ? x.methods.filter(m => opts.methodIds!.includes(m.ms.id)) : x.methods;
  const partial = phases.length < x.phases.filter(ph => x.ras.some(r => r.ra.phase === ph.key)).length || msList.length < x.methods.length || cppList.length < x.cpps.length;
  const onlyRehearsals = phases.length > 0 && phases.every(ph => ph.key === "rehearsals") && !withCpps;
  const [logo, showLogo] = await Promise.all([fetchLogoAsset(), showLogoAsset(x.showLogoUrl)]);
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const lastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40;
  const band = () => {
    doc.setFillColor(197, 217, 241); doc.rect(0, 0, W, 18, "F");
    doc.setTextColor(20, 30, 60); doc.setFont("helvetica", "bolditalic"); doc.setFontSize(14); doc.text(p.show, M, 9);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text("Production Solutions Group", M, 14.5);
    drawBandLogos(doc, logo, showLogo, W - M, 2.5, 13, 40);
    doc.setTextColor(0, 0, 0);
  };
  const base = { theme: "grid" as const, margin: { left: M, right: M, top: 26, bottom: 16 }, rowPageBreak: "avoid" as const, styles: { fontSize: 9, cellPadding: 2, lineColor: [150, 150, 160] as [number, number, number], lineWidth: 0.2, textColor: [0, 0, 0] as [number, number, number] }, headStyles: { fillColor: [237, 241, 249] as [number, number, number], textColor: [0, 0, 0] as [number, number, number], fontStyle: "bold" as const } };
  const heading = (t: string, y: number) => { doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...BLUE); doc.text(t, M, y); doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal"); return y + 3; };

  // ── Cover ──
  band();
  doc.setFont("helvetica", "bold"); doc.setFontSize(22); doc.setTextColor(...BLUE); doc.text(partial ? `Show H&S pack: ${phases.length ? phases.map(ph => ph.label.toLowerCase()).join(", ") : "part"}` : "Show H&S pack", M, 36);
  doc.setFontSize(11); doc.setTextColor(60, 60, 70); doc.setFont("helvetica", "normal");
  doc.text(doc.splitTextToSize(`${p.show} · ${p.company} · ${p.consultant ? `RAMS by an outside H&S consultant, ${p.consultant}` : "written by PSG, no outside H&S consultant"}`, W - 2 * M) as string[], M, 44);
  let y = heading("Sign-off", 58);
  autoTable(doc, { ...base, startY: y, head: [["", "Name", "Date"]], body: [
    ["Written by the production manager", p.writtenName ?? "", dmy(p.writtenAt)],
    ["Reviewed by PSG's competent person", [p.reviewedName, p.competentQual].filter(Boolean).join(", "), dmy(p.reviewedAt)],
    ["Countersigned by a director", p.counterName ? `${p.counterName}${p.highAgreed ? " (agreed the extra actions on RAs still High after controls)" : ""}` : "", dmy(p.counterAt)],
  ], columnStyles: { 0: { cellWidth: 62, fontStyle: "bold" }, 2: { cellWidth: 26 } } });
  y = lastY() + 3;
  if (p.counterSignature) { try { doc.addImage(p.counterSignature, "PNG", W - M - 50, y, 50, 15); doc.setFontSize(7.5); doc.setTextColor(90, 90, 100); doc.text("Director's signature", W - M - 50, y + 18); doc.setTextColor(0, 0, 0); } catch { /* the date shows it was signed */ } }
  if (p.status !== "signed") { doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(180, 40, 40); doc.text("DRAFT: not yet signed off. Don't use on site until a director has countersigned it.", M, y + 6); doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal"); }
  y += 26;
  if (p.rehearsalRoom && (!opts.phases || phases.some(ph => ph.key === "rehearsals"))) {
    y = heading("Rehearsal room", y);
    doc.setFontSize(9.5); const ln = doc.splitTextToSize(p.rehearsalRoom, W - 2 * M) as string[]; doc.text(ln, M, y + 4);
    y += 6 + ln.length * 4.5;
  }
  if (venues.length && !onlyRehearsals) {
    y = heading(venues.length === 1 ? "Venue" : "Venues", y);
    autoTable(doc, { ...base, startY: y, head: [["Venue", "Get-in", "Venue's RAMS", "Construction Phase Plan"]], body: venues.map(v => [v.venueName, v.getIn || "", VENUE_RAMS_LABEL[v.rams] + (v.receivedAt ? ` ${dmy(v.receivedAt)}` : v.askedAt ? ` ${dmy(v.askedAt)}` : ""), v.cpp ? `Version ${v.cpp.version}${v.cpp.status === "signed" ? ", signed" : ", not signed yet"}` : "None"]) });
    y = lastY() + 8;
  }
  if (x.files.length) {
    y = heading("The consultant's RAMS", y);
    doc.setFontSize(9); doc.text(doc.splitTextToSize(`These come as separate files with this pack: ${x.files.map(f => f.name).join("; ")}`, W - 2 * M) as string[], M, y + 3);
  }

  // ── Contents (filled in once the parts are drawn) ──
  doc.addPage("a4", "portrait"); band();
  const contentsPage = pageCount(doc);
  const parts: { what: string; page: number }[] = [];
  const startOf = () => pageCount(doc) + 1;

  for (const ph of phases) {
    const ras = x.ras.filter(r => r.ra.phase === ph.key);
    if (!ras.length) continue;
    const at = startOf();
    for (const r of ras) await buildRaPdf(r, { doc, logo, showLogo });
    parts.push({ what: `Risk assessments, ${ph.label.toLowerCase()}${ph.key === "rehearsals" && p.rehearsalRoom ? ` (${p.rehearsalRoom.split(/\n|,/)[0].trim()})` : ""}: ${ras.map(r => r.ra.ref).join(", ")}`, page: at });
  }
  for (const m of msList) { const at = startOf(); await buildMsPdf(m, p.show, { doc, logo, showLogo }); parts.push({ what: `Method statement ${m.ms.number}: ${m.ms.title}`, page: at }); }
  for (const c of cppList) { const at = startOf(); await buildCppPdf(c, { doc, logo, showLogo }); parts.push({ what: `Construction Phase Plan: ${c.cpp.venueName} (version ${c.cpp.version})`, page: at }); }

  const own = [1, contentsPage];
  if (opts.readList) {
    doc.addPage("a4", "portrait"); band();
    own.push(pageCount(doc));
    parts.push({ what: "Read and signed by the company and crew", page: pageCount(doc) });
    const yy = heading("Read and signed by the company and crew", 28);
    autoTable(doc, { ...base, startY: yy, head: [["Name", "Role", "Signed"]], body: x.readers.length ? x.readers.map(r => [r.name, r.role ?? "", r.signedAt ? `${dmy(r.signedAt)}${r.via === "paper" ? " (paper)" : " (Hub)"}` : "Not yet"]) : [["No one on the list yet", "", ""]], didDrawPage: () => band() });
  }

  doc.setPage(contentsPage);
  const cy = heading("Contents", 28);
  autoTable(doc, { ...base, startY: cy, head: [["", "Page"]], body: parts.length ? parts.map(t => [t.what, String(t.page)]) : [["Nothing in the pack yet", ""]], columnStyles: { 1: { cellWidth: 18, halign: "right" } }, styles: { ...base.styles, fontSize: 8.5 } });

  // Footer on the pack's own pages (each part has its own)
  for (const i of own) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(90, 90, 100);
    doc.text(`Production Solutions Group · Exported from PSG Hub ${dmy(new Date())}`, M, H - 7);
    doc.text(`${pageCount(doc)} pages in all`, W - M, H - 7, { align: "right" });
  }
  doc.setTextColor(0, 0, 0);
  doc.setPage(pageCount(doc));
  return doc;
}
