// Events stage 2.7: a proposal as a PDF (made in the browser), in the order of its sections, with the photos picked.
import jsPDF from "jspdf";
import { fetchLogoAsset, pdfSafe } from "@/lib/exports";
import type { Section } from "@/lib/eventProposalCore";
import { sectionHasContent } from "@/lib/eventProposalCore";

const W = 210, H = 297, M = 18;
type Lib = { cases: { id: number; title: string; venue: string | null; year: number | null; results: string | null }[]; cvs: { id: number; name: string; role: string | null }[]; photos: { id: number; src: string }[] };
export type ProposalPdf = { title: string; clientName: string; venue: string | null; eventDate: string | null; guests: number | null; version: number; sections: Section[] };

async function photoData(src: string): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const blob = await (await fetch(src)).blob();
    const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(blob); });
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = data; });
    // jsPDF takes JPEG and PNG: draw anything else onto a canvas first
    if (/^data:image\/(jpeg|png)/.test(data)) return { data, w: img.width, h: img.height };
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; c.getContext("2d")!.drawImage(img, 0, 0);
    return { data: c.toDataURL("image/jpeg", 0.85), w: img.width, h: img.height };
  } catch { return null; }
}

export async function buildProposalPdf(p: ProposalPdf, lib: Lib): Promise<jsPDF> {
  const logo = await fetchLogoAsset();
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const header = () => {
    doc.setFillColor(43, 59, 168); doc.rect(0, 0, W, 4, "F");
    if (logo) { try { const h = 9, w = (logo.w / logo.h) * h; doc.addImage(logo.dataUrl, "PNG", W - M - w, 8, w, h); } catch { /* no logo */ } }
  };
  header();
  let y = 30;
  const room = (need: number) => { if (y + need > H - 18) { doc.addPage(); header(); y = 26; } };
  const para = (text: string, size = 10, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size);
    for (const ln of doc.splitTextToSize(text, W - 2 * M) as string[]) { room(size * 0.5); doc.text(ln, M, y); y += size * 0.48; }
  };
  const date = p.eventDate ? new Date(`${p.eventDate}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null;
  for (const s of p.sections) {
    if (s.kind === "cover") {
      doc.setTextColor(74, 82, 128); para(`A PROPOSAL FOR ${p.clientName.toUpperCase()}`, 9, true); y += 2;
      doc.setTextColor(0, 12, 59); para(p.title, 22, true); y += 1;
      doc.setTextColor(74, 82, 128); para([p.venue, date, p.guests ? `${p.guests.toLocaleString("en-GB")} guests` : null].filter(Boolean).join(" · "), 10);
      doc.setTextColor(0, 0, 0); if (s.body) { y += 3; para(s.body); }
      y += 6; continue;
    }
    if (!sectionHasContent(s)) continue;
    room(20); doc.setTextColor(0, 12, 59);
    para(s.kind === "prices" ? "Choose your option" : s.kind === "cases" ? "We have done this before" : s.kind === "team" ? "Your team" : s.title, 14, true);
    doc.setTextColor(0, 0, 0); y += 1;
    if (s.body) { para(s.body); y += 2; }
    if (s.images.length) {
      const pics = (await Promise.all(s.images.slice(0, 6).map(id => { const ph = lib.photos.find(x => x.id === id); return ph ? photoData(ph.src) : null; }))).filter(Boolean) as { data: string; w: number; h: number }[];
      const cw = (W - 2 * M - 8) / 3, ch = cw * 0.75;
      pics.forEach((ph, i) => {
        if (i % 3 === 0) { if (i) y += ch + 4; room(ch + 4); }
        try { doc.addImage(ph.data, ph.data.startsWith("data:image/png") ? "PNG" : "JPEG", M + (i % 3) * (cw + 4), y, cw, ch); } catch { /* skip */ }
      });
      if (pics.length) y += ch + 6;
    }
    for (const v of s.kind === "venue" ? s.venues : []) { para(v.name, 10.5, true); para([v.capacity && `Capacity: ${v.capacity}`, v.layout && `Layout: ${v.layout}`, v.hold && `Hold: ${v.hold}`].filter(Boolean).join(" · ")); y += 2; }
    if (s.kind === "prices") {
      for (const o of s.options) {
        room(16); para(`${o.name}${o.recommended ? " (recommended)" : ""}: ${o.price != null ? `£${o.price.toLocaleString("en-GB", { maximumFractionDigits: 2 })}` : "£[price]"}`, 11.5, true);
        for (const it of o.items) para(`•  ${it}`);
        y += 2;
      }
      doc.setTextColor(74, 82, 128); para("Prices exclude VAT.", 9); doc.setTextColor(0, 0, 0);
    }
    for (const id of s.kind === "cases" ? s.caseStudyIds : []) { const c = lib.cases.find(x => x.id === id); if (!c) continue; para(c.title, 10.5, true); const sub = [c.venue, c.year].filter(Boolean).join(" · "); if (sub) para(sub, 9); if (c.results) para(c.results, 9.5); y += 2; }
    if (s.kind === "team") {
      for (const t of s.team) para(`${t.name}${t.role ? `, ${t.role}` : ""}`);
      for (const id of s.cvIds) { const c = lib.cvs.find(x => x.id === id); if (c && !s.team.some(t => t.name === c.name)) para(`${c.name}${c.role ? `, ${c.role}` : ""}`); }
    }
    if (s.kind === "timeline") for (const t of s.timeline) para(`${t.label}: ${t.when || "[date]"}`);
    if (s.kind === "terms") para("Choose an option, read the PSG Event T&Cs and sign online.", 10, true);
    y += 6;
  }
  const n = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(90, 90, 100); doc.text(`Production Solutions Group · ${p.title} · v${p.version}`, M, H - 8); doc.text(`Page ${i} of ${n}`, W - M, H - 8, { align: "right" }); }
  doc.setTextColor(0, 0, 0);
  return doc;
}
