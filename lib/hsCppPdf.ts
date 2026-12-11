// Group H&S stage 7 (11 Dec 2026): a Construction Phase Plan as an A4 PDF, made in the browser, on PSG's
// CPP template (board 13): the plan (job, client, dates, location, client details, who compiled it,
// what the job is), working together (team and CDM roles, trades, welfare, key risks, zone rules, F10),
// risk management (health and safety risks, each as activity, risk and what you need to do) and the
// sign-off. The company's name, address and number on every page.
import jsPDF from "jspdf";
import { autoTable, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { drawBandLogos, showLogoAsset } from "@/lib/hsPdfLogo";
import { F10_RULE } from "@/lib/hsCppCore";
import type { CppDetail } from "@/lib/hsCpp";

const W = 210, H = 297, M = 14, TOP = 26;
const NAVY: [number, number, number] = [0, 12, 59];
const dmy = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("en-GB") : "");
const INTRO = "The Construction (Design and Management) Regulations 2015 require a Construction Phase Plan for the period of construction work. It sets out how the get-in, fit-up and get-out will be managed safely, and who is responsible. Everyone on the job should know what's expected of them; the plan is updated as the job changes.";

/** `into`: draw it on new pages at the end of another document (the whole show pack). */
export async function buildCppPdf(data: CppDetail, into?: { doc: jsPDF; logo: LogoAsset; showLogo?: LogoAsset }): Promise<jsPDF> {
  const c = data.cpp, d = c.data;
  const logo = into ? into.logo : await fetchLogoAsset();
  const showLogo = into ? into.showLogo ?? null : await showLogoAsset(data.showLogoUrl);
  const doc = into?.doc ?? pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  if (into) doc.addPage("a4", "portrait");
  const first = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  const header = () => {
    doc.setFillColor(...NAVY); doc.rect(0, 0, W, 16, "F");
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(10);
    doc.text("CDM 2015 – CONSTRUCTION PHASE PLAN (CPP)", M, 10);
    drawBandLogos(doc, logo, showLogo, W - M, 3, 10, 34);
    doc.setTextColor(0, 0, 0);
  };
  const lastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? TOP;
  const base = { theme: "grid" as const, margin: { left: M, right: M, top: TOP, bottom: 16 }, rowPageBreak: "avoid" as const, didDrawPage: () => header(),
    styles: { fontSize: 9, cellPadding: 1.8, valign: "top" as const, lineColor: [150, 150, 160] as [number, number, number], lineWidth: 0.2, textColor: [0, 0, 0] as [number, number, number] } };
  const kv = (rows: [string, string][], startY: number) => autoTable(doc, { ...base, startY, body: rows.map(([k, v]) => [k, v || "—"]), columnStyles: { 0: { cellWidth: 58, fontStyle: "bold", fillColor: [237, 241, 249] } } });
  const heading = (text: string, y: number) => { doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(text, M, y); doc.setTextColor(0, 0, 0); return y + 3; };

  // ── Part 1: the plan ──
  header();
  doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(...NAVY);
  doc.text(doc.splitTextToSize(d.jobName || data.pack.show, W - 2 * M) as string[], M, 30);
  doc.setFontSize(11); doc.setTextColor(60, 60, 70); doc.text(`Client: ${d.client || "—"} · ${c.venueName} · version ${c.version}`, M, 38);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(0, 0, 0);
  const intro = doc.splitTextToSize(INTRO, W - 2 * M) as string[];
  doc.text(intro, M, 45);
  kv([
    ["Get-in and fit-up", d.getIn], ["Get-out", d.getOut], ["Location", d.location],
    ["Client", d.client], ["Client primary contact", d.clientContact], ["Principal designer contact", d.principalDesigner], ["Principal contractor contact", d.principalContractor],
    ["Production managers", d.productionManagers], ["Health & safety consultant", d.consultant], ["Construction Phase Plan compiled by", d.compiledBy],
  ], 47 + intro.length * 4);
  let y = heading("What is the job associated with?", lastY() + 8);
  autoTable(doc, { ...base, startY: y, body: d.work.map(w => [w.work, w.covers]), columnStyles: { 0: { cellWidth: 58, fontStyle: "bold" } } });
  kv([["Construction schedule", d.schedule], ["Is there anything the receiving venue has made you aware of?", d.venueNotes || "No"]], lastY() + 4);

  // ── Part 2: working together ──
  doc.addPage(); header();
  y = heading("Working together: who is working on the job?", TOP + 4);
  autoTable(doc, { ...base, startY: y, head: [["Role", "Who", "CDM role"]], headStyles: { fillColor: [237, 241, 249], textColor: [0, 0, 0], fontStyle: "bold" }, body: d.team.map(t => [t.role, t.who, t.cdm]), columnStyles: { 0: { cellWidth: 50, fontStyle: "bold" }, 2: { cellWidth: 46 } } });
  kv([
    ["Other workers / trades taking part", d.otherTrades], ["Trades involved", d.trades],
    ["Responsibility for the work being managed safely", d.responsibility], ["Key welfare arrangements (toilet, washing with hot and cold running water, rest)", d.welfare],
    ["Key safety risks on this project", d.keyRisks.join(" · ")],
    ["Construction zone rules", d.zoneRules.map(z => `• ${z}`).join("\n")],
    ["Does this job need to be notified to HSE via Form F10?", `${d.f10 === "yes" ? "Yes" : d.f10 === "no" ? "No" : "—"}\n${F10_RULE}`],
  ], lastY() + 4);

  // ── Part 3: risk management ──
  doc.addPage(); header();
  y = heading("Organise – risk management", TOP + 4) + 4;
  for (const kind of ["health", "safety"] as const) {
    const items = d.risks.filter(r => r.kind === kind);
    if (!items.length) continue;
    if (y > H - 50) { doc.addPage(); header(); y = TOP + 4; }
    y = heading(kind === "health" ? "Health risks" : "Safety risks", y + 4);
    autoTable(doc, { ...base, startY: y, head: [["Activity", kind === "health" ? "Health risk" : "Safety risk", "You will need to"]], headStyles: { fillColor: [237, 241, 249], textColor: [0, 0, 0], fontStyle: "bold" },
      body: items.map(r => [`${r.trade && r.trade !== "Health" ? `${r.trade}: ` : ""}${r.activity}`, r.risk, r.needTo.map(n => `• ${n}`).join("\n")]), columnStyles: { 0: { cellWidth: 52 }, 1: { cellWidth: 48 } } });
    y = lastY() + 4;
  }

  // ── Part 4: sign-off ──
  y += 4;
  if (y > H - 75) { doc.addPage(); header(); y = TOP + 4; }
  y = heading("Sign-off", y);
  autoTable(doc, { ...base, startY: y, head: [["", "Name", "Signed", "Date"]], headStyles: { fillColor: [237, 241, 249], textColor: [0, 0, 0], fontStyle: "bold" },
    body: [
      ["Client representative", [c.clientRepName, c.clientRepContact].filter(Boolean).join("\n"), "", dmy(c.clientAt)],
      ["Reviewed by (competent person)", c.reviewedName ? [c.reviewedName, data.pack.competentQual].filter(Boolean).join(", ") : "", c.reviewedAt ? "[reviewed in PSG Hub]" : "", dmy(c.reviewedAt)],
      ["Countersigned (director)", c.counterName ?? "", "", dmy(c.counterAt)],
    ],
    bodyStyles: { minCellHeight: 14 }, columnStyles: { 0: { cellWidth: 46, fontStyle: "bold" }, 2: { cellWidth: 40 }, 3: { cellWidth: 24 } },
    didDrawCell: cell => {
      if (cell.section !== "body" || cell.column.index !== 2) return;
      const sig = cell.row.index === 0 ? data.signatures.client : cell.row.index === 2 ? data.signatures.counter : null;
      if (sig) { try { doc.addImage(sig, "PNG", cell.cell.x + 1, cell.cell.y + 1, cell.cell.width - 2, cell.cell.height - 2); } catch { /* the date still shows it was signed */ } }
    },
  });

  // ── Footer on every page ──
  const last = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  const who = [data.footer.legalName ?? "Production Solutions Group", data.footer.address, data.footer.companyNumber ? `Company No. ${data.footer.companyNumber}` : null].filter(Boolean).join(" · ");
  for (let i = first; i <= last; i++) {
    doc.setPage(i); doc.setFontSize(7); doc.setTextColor(90, 90, 100);
    doc.text(doc.splitTextToSize(`${who} · Exported from PSG Hub ${dmy(new Date())}`, W - 2 * M - 24) as string[], M, H - 8);
    doc.text(`Page ${i - first + 1} of ${last - first + 1}`, W - M, H - 8, { align: "right" });
  }
  doc.setPage(last);
  doc.setTextColor(0, 0, 0);
  return doc;
}
