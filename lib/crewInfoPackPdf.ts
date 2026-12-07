// Replacing TeamTrack, stage 2d (7 Dec 2026): a crew booking's info pack as a portrait A4 PDF, made in
// the browser. The full-colour PSG logo on white at the top (not the navy strip: the logo keeps its
// colours), the job and its dates, where to go and who to ask, then the schedule (each day, each
// role's call and finish, splits and overnight shifts, who's on it), the crew list, hotels and kit.
import jsPDF from "jspdf";
import { addFooters, autoTable, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { packFileName, type InfoPack } from "@/lib/crewInfoPackCore";

type Doc = jsPDF & { lastAutoTable: { finalY: number } };
const NAVY: [number, number, number] = [10, 25, 65];
const W = 210, M = 14;
const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function buildInfoPackPDF(p: InfoPack, logo: LogoAsset): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })) as Doc;
  let y = 12;
  if (logo) {
    const aspect = logo.w / logo.h;
    let lh = 22, lw = lh * aspect;
    if (lw > 60) { lw = 60; lh = lw / aspect; }
    doc.addImage(logo.dataUrl, "PNG", M, y, lw, lh, undefined, "FAST");
  }
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold"); doc.setFontSize(18);
  doc.text("CREW INFO PACK", W - M, y + 6, { align: "right" });
  doc.setFontSize(12);
  doc.text(doc.splitTextToSize(p.title, 110) as string[], W - M, y + 13, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(60, 60, 60);
  doc.text([p.number, p.dates].filter(Boolean).join("  ·  "), W - M, y + 24, { align: "right" });
  y = 40;
  doc.setDrawColor(...NAVY); doc.setLineWidth(0.8); doc.line(M, y, W - M, y);
  y += 4;
  if (p.cancelled) {
    doc.setFillColor(200, 30, 30); doc.rect(M, y, W - 2 * M, 9, "F");
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(11);
    doc.text("THIS JOB HAS BEEN CANCELLED", W / 2, y + 6, { align: "center" });
    y += 13;
  }
  doc.setTextColor(0, 0, 0);

  const who = (x: { name: string; phone: string | null } | null) => (x ? `${x.name}${x.phone ? `, ${x.phone}` : ""}` : null);
  const facts = ([
    ["Where", p.where], ["Crew chief", who(p.chief)], ["Production manager", who(p.pm)],
    ["Office", `${p.company}${p.companyPhone ? `, ${p.companyPhone}` : ""}`], ["What to wear", p.wear],
  ] as [string, string | null][]).filter(r => r[1]);
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, theme: "plain", body: facts,
    styles: { fontSize: 10, cellPadding: { top: 1.2, bottom: 1.2, left: 0, right: 2 } },
    columnStyles: { 0: { cellWidth: 40, fontStyle: "bold", textColor: NAVY } },
  });
  y = doc.lastAutoTable.finalY + 3;
  if (p.notes) {
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text("Notes", M, y + 4);
    doc.setFont("helvetica", "normal"); doc.setTextColor(0, 0, 0);
    const lines = doc.splitTextToSize(p.notes, W - 2 * M) as string[];
    doc.text(lines, M, y + 9);
    y += 9 + lines.length * 4.4;
  }

  const heading = (t: string) => {
    if (y > 260) { doc.addPage(); y = 16; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY);
    doc.text(t, M, y + 6); y += 8; doc.setTextColor(0, 0, 0);
  };
  const table = { margin: { left: M, right: M }, headStyles: { fillColor: NAVY }, styles: { fontSize: 9, cellPadding: 1.8, valign: "top" as const } };

  heading("Schedule");
  if (!p.days.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.text("The schedule is to follow.", M, y + 4); y += 8; }
  else {
    const body: unknown[] = [];
    for (const d of p.days) {
      d.shifts.forEach((s, n) => {
        const extra = [s.notes, s.kit ? `Kit: ${s.kit}` : null].filter(Boolean).join("\n");
        body.push([
          ...(n === 0 ? [{ content: `${d.date ? dayWords(d.date) : "Day"}${d.label ? `\n${d.label}` : ""}`, rowSpan: d.shifts.length, styles: { fontStyle: "bold" } }] : []),
          `${s.role}${s.count > 1 ? ` ×${s.count}` : ""}`,
          { content: s.times, styles: s.night ? { fontStyle: "bold" } : {} },
          s.people.length >= s.count ? s.people.join(", ") : [...s.people, `${s.count - s.people.length} to be confirmed`].join(", "),
          extra,
        ]);
      });
    }
    autoTable(doc, { ...table, startY: y, head: [["Day", "Role", "Call – finish", "Who", "Notes"]], body: body as never, columnStyles: { 0: { cellWidth: 26 }, 1: { cellWidth: 32 }, 2: { cellWidth: 34 } } });
    y = doc.lastAutoTable.finalY + 4;
  }

  heading("Crew");
  autoTable(doc, { ...table, startY: y, head: [["Name", "Role", "Days"]], body: p.crew.length ? p.crew.map(c => [c.name, c.role, c.days]) : [["Crew to be confirmed", "", ""]] });
  y = doc.lastAutoTable.finalY + 4;

  if (p.hotels.length) {
    heading("Hotels we've booked");
    autoTable(doc, { ...table, startY: y, head: [["Name", "Hotel"]], body: p.hotels.map(h => [h.name, h.note ?? "Details to follow"]) });
    y = doc.lastAutoTable.finalY + 4;
  }
  if (p.kit.length) {
    heading("Kit to bring");
    autoTable(doc, { ...table, startY: y, head: [["Role", "Kit"]], body: p.kit.map(k => [k.role, k.kit]) });
  }
  addFooters(doc, false);
  return doc;
}

/** Make the pack with the PSG logo: for downloading or sending. */
export async function makeInfoPackPDF(p: InfoPack) {
  return buildInfoPackPDF(p, await fetchLogoAsset());
}
export async function downloadInfoPack(p: InfoPack) {
  (await makeInfoPackPDF(p)).save(packFileName(p));
}
