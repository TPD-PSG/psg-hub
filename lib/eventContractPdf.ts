// Events stage 2.5: an event contract or variation as a PDF (made in the browser): the wording, then the client's
// signature, name, position and date once signed.
import jsPDF from "jspdf";
import { fetchLogoAsset, pdfSafe } from "@/lib/exports";

const W = 210, H = 297, M = 18;
export type ContractPdf = { title: string; event: string; body: string; status: string; signedName: string | null; position: string | null; signedAt: string | Date | null; signature: string | null };

export async function buildContractPdf(c: ContractPdf): Promise<jsPDF> {
  const logo = await fetchLogoAsset();
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const header = () => {
    doc.setFillColor(197, 217, 241); doc.rect(0, 0, W, 16, "F");
    doc.setTextColor(20, 30, 60); doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text(c.event, M, 10);
    if (logo) { try { const h = 10, w = (logo.w / logo.h) * h; doc.addImage(logo.dataUrl, "PNG", W - M - w, 3, w, h); } catch { /* no logo */ } }
    doc.setTextColor(0, 0, 0);
  };
  header();
  let y = 28;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
  for (const para of c.body.split("\n")) {
    const lines = para ? (doc.splitTextToSize(para, W - 2 * M) as string[]) : [""];
    const bold = /^(\d+\. |Event management contract|Variation \d+|PSG Event Terms|Cancellation schedule|What changes:)/.test(para);
    doc.setFont("helvetica", bold ? "bold" : "normal");
    for (const ln of lines) {
      if (y > H - 20) { doc.addPage(); header(); y = 26; }
      doc.text(ln, M, y); y += 4.6;
    }
  }
  if (y > H - 60) { doc.addPage(); header(); y = 30; }
  y += 6;
  doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text("Signed for the client", M, y); y += 6;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
  if (c.status === "signed" && c.signedName) {
    if (c.signature) { try { doc.addImage(c.signature, "PNG", M, y, 60, 18); } catch { /* the name and date show it */ } }
    y += 22;
    doc.text(`${c.signedName}${c.position ? `, ${c.position}` : ""}`, M, y); y += 5;
    doc.text(`Signed online ${c.signedAt ? new Date(c.signedAt).toLocaleString("en-GB", { timeZone: "Europe/London" }) : ""}`, M, y);
  } else {
    doc.setTextColor(180, 40, 40); doc.text("Not signed yet.", M, y); doc.setTextColor(0, 0, 0);
  }
  const n = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(90, 90, 100); doc.text(`Production Solutions Group · ${c.title}`, M, H - 8); doc.text(`Page ${i} of ${n}`, W - M, H - 8, { align: "right" }); }
  doc.setTextColor(0, 0, 0);
  return doc;
}
