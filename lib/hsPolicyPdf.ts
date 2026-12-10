// Group H&S stage 2 (10 Dec 2026): the policy pack as an A4 portrait PDF, made in the browser: the
// policy's three sections, the organisation table and site arrangements (as issued), the policies
// under it, and the director's signature. A draft prints with DRAFT across the top.
import jsPDF from "jspdf";
import { addFooters, autoTable, drawPsgLogo, fetchLogoAsset, pdfSafe } from "@/lib/exports";
import { SECTIONS, SUB_STATE_LABEL, type PolicySnapshot, type SubPolicyState } from "@/lib/hsPolicyCore";
import type { PolicyForText } from "@/app/health-safety/policy/PolicyText";

const W = 210, H = 297, M = 16;
const day = (d: string | Date | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "");

export async function buildPolicyPdf(p: PolicyForText & { signature?: string | null }, tables: PolicySnapshot | null, subPolicies: { name: string; state: SubPolicyState }[]): Promise<jsPDF> {
  const logo = await fetchLogoAsset();
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const header = () => {
    doc.setFillColor(10, 25, 65); doc.rect(0, 0, W, 20, "F");
    let x = M;
    if (logo) { const h = 14, w = Math.min(36, (logo.w / logo.h) * h); drawPsgLogo(doc, logo, 6, 3, w, (w / (logo.w / logo.h))); x = 6 + w + 5; }
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(12);
    doc.text("Production Solutions Group", x, 12.5);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10);
    doc.text(`Health and Safety Policy · version ${p.number}`, W - M, 12.5, { align: "right" });
    doc.setTextColor(0, 0, 0);
  };
  header();
  let y = 34;
  const room = (need: number) => { if (y + need > H - 18) { doc.addPage(); header(); y = 30; } };

  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.text("Health and Safety Policy", M, y);
  if (!p.issuedAt) { doc.setTextColor(163, 54, 31); doc.setFontSize(12); doc.text("DRAFT: NOT ISSUED", W - M, y, { align: "right" }); doc.setTextColor(0, 0, 0); }
  y += 7;
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(90, 90, 100);
  doc.text([`Version ${p.number}`, p.issuedAt ? `Issued ${day(p.issuedAt)}` : null, p.reviewDue ? `Review by ${day(p.reviewDue)}` : null].filter(Boolean).join("   ·   "), M, y);
  doc.setTextColor(0, 0, 0);
  y += 8;

  const para = (text: string) => {
    doc.setFont("helvetica", "normal"); doc.setFontSize(10.5);
    for (const block of text.split(/\n{2,}/)) {
      const lines = doc.splitTextToSize(block.trim(), W - 2 * M) as string[];
      for (const l of lines) { room(5.5); doc.text(l, M, y); y += 5.2; }
      y += 2.5;
    }
  };
  const heading = (t: string, size = 14) => { room(14); doc.setFont("helvetica", "bold"); doc.setFontSize(size); doc.text(t, M, y); y += size > 12 ? 7 : 6; };
  const table = (head: string[], body: string[][]) => {
    autoTable(doc, { startY: y, head: [head], body, margin: { left: M, right: M, top: 28, bottom: 18 }, styles: { fontSize: 9.5, cellPadding: 2, valign: "top" }, headStyles: { fillColor: [10, 25, 65], textColor: 255 }, didDrawPage: d => { if (d.pageNumber > 1) header(); } });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8;
  };

  SECTIONS.forEach((s, i) => {
    const body = p[s.key];
    if (!body) return;
    heading(`${i + 1}  ${s.title}`);
    para(body);
    if (s.key === "statement" && p.issuedAt) signature();
  });
  if (tables) {
    heading("Organisation: who is responsible", 12);
    table(["Role", "Who", "Covers"], tables.roles.map(r => [r.title, r.who || "Not named yet", r.covers ?? ""]));
    if (tables.sites.length && tables.arrangements.length) {
      heading("Arrangements by site", 12);
      table(["Arrangement", ...tables.sites.map(s => s.name)], tables.arrangements.map(a => [a.label, ...tables.sites.map(s => a.values[String(s.id)] || "—")]));
    }
  }
  if (subPolicies.length) {
    heading("Policies under this one", 12);
    table(["Policy", "Status"], subPolicies.map(s => [s.name, SUB_STATE_LABEL[s.state]]));
  }
  if (p.issuedAt && !p.statement) signature();

  function signature() {
    room(34);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10);
    doc.text("Signed", M, y + 4);
    if (p.signature) { try { doc.addImage(p.signature, "PNG", M + 16, y - 4, 50, 18); } catch { /* an unreadable image: the name still prints */ } }
    y += 18;
    doc.setDrawColor(150, 150, 160); doc.line(M + 16, y, M + 76, y);
    y += 5;
    doc.text(`${p.signedName ?? ""}${p.signedRole ? `, ${p.signedRole}` : ""}`, M + 16, y);
    doc.text(`Date  ${day(p.issuedAt)}`, W - M, y, { align: "right" });
    y += 10;
  }

  addFooters(doc, false);
  return doc;
}
