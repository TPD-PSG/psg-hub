// Group H&S stage 7 part 2: the emails a show pack sends from the Hub (asking a venue for its RAMS, and
// the pack itself to the venue). The message is the production manager's own words, as typed.
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const okEmail = (v: unknown): v is string => typeof v === "string" && v.length <= 200 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v.trim());
/** Plain text as email paragraphs. */
export const messageHtml = (text: string) => text.trim().split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
/** A base64 PDF made by the page, checked; null if it isn't one. */
export function readPdf(v: unknown, max: number): string | null {
  const pdf = typeof v === "string" ? v.replace(/^data:application\/pdf;[^,]*,/, "") : "";
  if (!pdf || pdf.length > max || !/^[A-Za-z0-9+/]+=*$/.test(pdf) || !Buffer.from(pdf.slice(0, 16), "base64").toString("latin1").startsWith("%PDF")) return null;
  return pdf;
}
export const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "file";
