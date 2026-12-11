// Group H&S stage 3 (10 Dec 2026): a risk assessment as an A4 landscape PDF, made in the browser, in
// the group's one layout (board 8 of the mock-ups): light blue header band with the company and PSG
// logo, the review note, the activity box, 5 × 5 scoring grid and who is affected side by side, the
// description, the 12-column hazard table (never splitting a row; header and band repeat on every
// page), sign-off with Hub signatures, the key, and the read-and-signed list. Footer on every page.
import jsPDF from "jspdf";
import { autoTable, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { drawBandLogos, showLogoAsset } from "@/lib/hsPdfLogo";
import { bandOf, BAND_LABEL, firstScoreAbove, type Band, type Bands } from "@/lib/hsCore";
import { AFFECTED, LIKELIHOOD, LIKELIHOOD_SHORT, REVIEW_NOTE, SEVERITY, SEVERITY_SHORT, lines, rowScores, type HazardRow } from "@/lib/hsRaCore";
import type { RaDetail } from "@/lib/hsRa";

const W = 297, H = 210, M = 10;
const BLUE: [number, number, number] = [31, 78, 160];
const BAND_RGB: Record<Band, [number, number, number]> = { low: [0, 224, 0], medium: [255, 255, 0], high: [255, 153, 0], very_high: [255, 0, 0] };
const dmy = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("en-GB") : "");
const monthYear = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "not set");

/** `into`: draw it on new pages at the end of another document (the whole show pack), page numbers counted
 *  from its first page. In the pack it has no sign-off or read list of its own: the pack's cover and read list cover it. */
export async function buildRaPdf(data: RaDetail, into?: { doc: jsPDF; logo: LogoAsset; showLogo?: LogoAsset }): Promise<jsPDF> {
  const { ra, bands, footer } = data;
  const logo = into ? into.logo : await fetchLogoAsset();
  const showLogo = into ? into.showLogo ?? null : await showLogoAsset(data.showLogoUrl);
  const doc = into?.doc ?? pdfSafe(new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }));
  if (into) doc.addPage("a4", "landscape");
  const first = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  const TOP = 33; // below the band and the review note

  const header = () => {
    doc.setFillColor(197, 217, 241); doc.rect(0, 0, W, 18, "F");
    doc.setTextColor(20, 30, 60); doc.setFont("helvetica", "bolditalic"); doc.setFontSize(16);
    doc.text(ra.company.name, M, 9);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text("Production Solutions Group", M, 14.5);
    drawBandLogos(doc, logo, showLogo, W - M, 2.5, 13, 40);
    doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text("Risk Assessment", M, 25);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    const x = M + 34; doc.text(REVIEW_NOTE, x, 25);
    doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.2); doc.line(x, 25.8, x + doc.getTextWidth(REVIEW_NOTE), 25.8);
  };
  header();

  // ── The three boxes, the same height ──
  const y0 = TOP, bh = 44;
  doc.setDrawColor(120, 120, 130); doc.setLineWidth(0.3);
  // Activity
  doc.rect(M, y0, 104, bh);
  doc.setFontSize(8); doc.setTextColor(80, 80, 90); doc.text("Activity/Operation :", M + 2, y0 + 5);
  doc.setTextColor(...BLUE); doc.setFont("helvetica", "bold"); doc.setFontSize(15);
  const act = doc.splitTextToSize(`${ra.ref} ${ra.title}`, 98) as string[];
  doc.text(act.slice(0, 3), M + 2, y0 + 12);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(0, 0, 0);
  doc.text(`Location: ${ra.location ?? ""}`, M + 2, y0 + bh - 4);
  // Scoring grid: severity across, likelihood down
  const gx = M + 107, gw = 78, cw = gw / 6, ch = bh / 6;
  doc.setFontSize(7.5);
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
    const x = gx + c * cw, y = y0 + r * ch;
    if (r === 0 && c === 0) { doc.rect(x, y, cw, ch); continue; }
    if (r === 0 || c === 0) { doc.setFillColor(237, 241, 249); doc.rect(x, y, cw, ch, "FD"); doc.setFont("helvetica", "bold"); doc.text(r === 0 ? SEVERITY_SHORT[c - 1] : LIKELIHOOD_SHORT[r - 1], x + cw / 2, y + ch / 2 + 1.2, { align: "center" }); continue; }
    const score = r * c;
    doc.setFillColor(...BAND_RGB[bandOf(score, bands)]); doc.rect(x, y, cw, ch, "FD");
    doc.setFont("helvetica", "normal"); doc.text(String(score), x + cw / 2, y + ch / 2 + 1.2, { align: "center" });
  }
  // Who is affected
  const ax = gx + gw + 3, aw = W - M - ax, rh = bh / (AFFECTED.length + 1);
  doc.rect(ax, y0, aw, bh);
  doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.text("Who is affected by this operation?", ax + 2, y0 + rh / 2 + 1.3);
  doc.setFont("helvetica", "normal");
  AFFECTED.forEach((a, i) => {
    const y = y0 + (i + 1) * rh;
    doc.line(ax, y, ax + aw, y);
    doc.text(a.label, ax + 2, y + rh / 2 + 1.3);
    const v = ra.affected[a.key];
    doc.text(v === true ? "Yes" : v === false ? "No" : "—", ax + aw - 4, y + rh / 2 + 1.3, { align: "right" });
  });
  doc.line(ax + aw - 22, y0 + rh, ax + aw - 22, y0 + bh);

  // Description
  let y = y0 + bh + 4;
  const desc = doc.splitTextToSize(ra.description ?? "", W - 2 * M - 4) as string[];
  const dh = Math.max(12, 8 + desc.length * 4);
  doc.rect(M, y, W - 2 * M, dh);
  doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.text("Description of Activity:", M + 2, y + 5);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(desc, M + 2, y + 9.5);
  y += dh + 4;

  // ── The hazard table ──
  const VERT = new Set([2, 3, 4, 8, 9, 10]);
  const head = ["Hazard", "Possible Effects/ Harm", "Likelihood", "Severity", "Risk factor", "Risk rating prior to control measures being taken", "Recommended control measures", "Further action required/review timescale", "Revised likelihood", "Revised Severity", "Revised Risk Factor", "Revised Risk Rating"];
  const hz = ra.hazards as unknown as HazardRow[];
  const body = hz.map(h => {
    const s = rowScores(h, bands);
    const further = [h.furtherAction ?? "", h.actionOwner || h.actionDue ? `(${[h.actionOwner, h.actionDue ? dmy(h.actionDue) : null].filter(Boolean).join(", by ")})` : ""].filter(Boolean).join("\n");
    return [h.hazard, h.effects ?? "", h.likelihood || "", h.severity || "", s.before ?? "", s.beforeBand ? BAND_LABEL[s.beforeBand].toUpperCase() : "",
      lines(h.controls).map(l => `• ${l}`).join("\n"), further, h.revisedLikelihood ?? "", h.revisedSeverity ?? "", s.after ?? "", s.afterBand ? BAND_LABEL[s.afterBand].toUpperCase() : ""].map(String);
  });
  const bandAt = (row: number, col: number) => { const s = rowScores(hz[row], bands); return col === 5 ? s.beforeBand : col === 11 ? s.afterBand : null; };
  autoTable(doc, {
    startY: y, head: [head], body, theme: "grid", showHead: "everyPage", rowPageBreak: "avoid",
    margin: { left: M, right: M, top: TOP, bottom: 14 },
    styles: { fontSize: 7.5, cellPadding: 1.4, valign: "top", lineColor: [120, 120, 130], lineWidth: 0.2, textColor: [0, 0, 0] },
    headStyles: { fillColor: [237, 241, 249], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 7, minCellHeight: 28, valign: "bottom" },
    columnStyles: { 0: { cellWidth: 32 }, 1: { cellWidth: 28 }, 2: { cellWidth: 8, halign: "center" }, 3: { cellWidth: 8, halign: "center" }, 4: { cellWidth: 9, halign: "center" }, 5: { cellWidth: 21, halign: "center", fontStyle: "bold" }, 6: { cellWidth: 82 }, 7: { cellWidth: 42 }, 8: { cellWidth: 8, halign: "center" }, 9: { cellWidth: 8, halign: "center" }, 10: { cellWidth: 9, halign: "center" }, 11: { cellWidth: 22, halign: "center", fontStyle: "bold" } },
    didParseCell: c => {
      if (c.section === "head" && VERT.has(c.column.index)) c.cell.text = [""];
      if (c.section === "body") { const b = bandAt(c.row.index, c.column.index); if (b) { c.cell.styles.fillColor = BAND_RGB[b]; if (b === "very_high") c.cell.styles.textColor = [255, 255, 255]; } }
    },
    didDrawCell: c => {
      if (c.section === "head" && VERT.has(c.column.index)) {
        doc.setFont("helvetica", "bold"); doc.setFontSize(7);
        doc.text(head[c.column.index], c.cell.x + c.cell.width / 2 + 1.2, c.cell.y + c.cell.height - 1.5, { angle: 90 });
      }
    },
    didDrawPage: () => header(),
  });
  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 5;
  const room = (need: number) => { if (y + need > H - 16) { doc.addPage(); header(); y = TOP; } };

  // ── Sign-off (not inside the show pack) ──
  if (!into) room(30);
  const signLine = (label: string, name: string | null, pos: string | null, sig: string | null, at: Date | string | null, paper: boolean) => {
    doc.setFontSize(8.5); doc.setFont("helvetica", "bold"); doc.text(label, M, y + 5);
    doc.setFont("helvetica", "normal");
    doc.text(name ?? "—", M + 30, y + 5); doc.text("Position:", M + 85, y + 5); doc.text(pos ?? "—", M + 100, y + 5);
    doc.text("Signed:", M + 150, y + 5);
    if (sig) { try { doc.addImage(sig, "PNG", M + 163, y - 2, 34, 10); } catch { doc.text("[signed in Hub]", M + 163, y + 5); } }
    else doc.text(name && at ? (paper ? "[signed on paper]" : "[signed in Hub]") : "—", M + 163, y + 5);
    doc.text("Date:", M + 215, y + 5); doc.text(at ? dmy(at) : "—", M + 225, y + 5);
    doc.setDrawColor(180, 180, 190); doc.line(M, y + 7, W - M, y + 7);
    y += 11;
  };
  if (!into) {
    signLine("Assessed by:", ra.assessedName, ra.assessedPosition, ra.assessedSignature, ra.assessedAt, !!ra.importedFrom && !ra.assessedSignature);
    signLine("Countersigned:", ra.counterName, ra.counterPosition, ra.counterSignature, ra.counterAt, false);
  }

  // ── Key ──
  room(26);
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold"); doc.text("Likelihood:", M, y + 4); doc.setFont("helvetica", "normal");
  doc.text(LIKELIHOOD.map((l, i) => `${i + 1} ${l}`).join("    "), M + 20, y + 4);
  doc.setFont("helvetica", "bold"); doc.text("Severity:", M, y + 9); doc.setFont("helvetica", "normal");
  doc.text(SEVERITY.map((l, i) => `${i + 1} ${l}`).join("    "), M + 20, y + 9);
  const keys: [Band, string, string][] = [
    ["low", `LOW (1–${bands.lowMax})`, "Manage by routine procedures"],
    ["medium", `MEDIUM (${firstScoreAbove(bands.lowMax)}–${bands.mediumMax})`, "Prompt action, action plan required"],
    ["high", `HIGH (${firstScoreAbove(bands.mediumMax)}–25)`, "Immediate action required"],
  ];
  const kw = (W - 2 * M - 8) / 3;
  keys.forEach(([b, label, means], i) => {
    const x = M + i * (kw + 4);
    doc.setFillColor(...BAND_RGB[b]); doc.setDrawColor(120, 120, 130); doc.rect(x, y + 12, kw, 9, "FD");
    doc.setFont("helvetica", "bold"); doc.text(`Risk Score ${label}`, x + 2, y + 16); doc.setFont("helvetica", "normal"); doc.text(means, x + 2, y + 19.5);
  });
  y += 26;

  // ── Read and signed (not inside the show pack) ──
  if (!into) {
  room(24);
  doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text("By signing I confirm I have read and understood this risk assessment", M, y + 4);
  y += 6;
  const readers = ra.readers.length ? ra.readers : [];
  const blanks = Math.max(0, 4 - readers.length);
  autoTable(doc, {
    startY: y, head: [["Print name", "Position", "Signed", "Date"]], theme: "grid", rowPageBreak: "avoid",
    body: [...readers.map(r => [r.name, r.position ?? "", r.signedAt ? (r.via === "paper" ? "signed on paper" : "signed in Hub") : "", r.signedAt ? dmy(r.signedAt) : ""]), ...Array.from({ length: blanks }, () => ["", "", "", ""])],
    margin: { left: M, right: M, top: TOP, bottom: 14 },
    styles: { fontSize: 8, cellPadding: 1.8, minCellHeight: 7, lineColor: [120, 120, 130], lineWidth: 0.2, textColor: [0, 0, 0] },
    headStyles: { fillColor: [237, 241, 249], textColor: [0, 0, 0], fontStyle: "bold" },
    didDrawPage: () => header(),
  });
  }

  // ── Footer ──
  const last = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  const who = [footer.legalName ?? "Production Solutions Group", footer.companyNumber].filter(Boolean).join(" · ");
  for (let i = first; i <= last; i++) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(90, 90, 100);
    doc.text(`${who} · Exported from PSG Hub ${dmy(new Date())} · Next review: ${monthYear(ra.reviewDue)}`, M, H - 6);
    doc.text(`Page ${i - first + 1} of ${last - first + 1}`, W - M, H - 6, { align: "right" });
  }
  doc.setPage(last);
  doc.setTextColor(0, 0, 0);
  return doc;
}

export type { Bands };
