// Marketing stage 3a (6 Dec 2026): the email newsletter and its consent rules, kept free of the
// database so tests can check them. Rules enforced here and at send time, not left to people:
// - only contacts with recorded consent get newsletters: a website sign-up confirmed by email (double
//   opt-in), someone added in the Hub with how and when they agreed, or an existing client contact
//   (soft opt-in: they bought similar services from us and can say no in every email);
// - every email has an unsubscribe link; unsubscribing works at once and is never undone by an import;
// - PSG's privacy contact and ICO registration are in every footer.

export const CONSENT_SOURCES = [
  { key: "website", label: "Website sign-up (confirmed by email)" },
  { key: "hub", label: "Added in the Hub with their agreement" },
  { key: "soft_opt_in", label: "Existing client (soft opt-in)" },
] as const;
export type ConsentSource = (typeof CONSENT_SOURCES)[number]["key"];
export const consentLabel = (k: string) => CONSENT_SOURCES.find(c => c.key === k)?.label ?? k;

export const PRIVACY_EMAIL = "privacy@production-solutions.group";
export const ICO_NUMBER = "ZB885209";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const cleanEmail = (v: unknown) => { const e = String(v ?? "").trim().toLowerCase(); return EMAIL.test(e) && e.length <= 200 ? e : null; };
export const brandIdsOf = (s: string | null | undefined): number[] => { try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.map(Number).filter(n => Number.isInteger(n) && n > 0) : []; } catch { return []; } };

/** Someone added in the Hub: an email, and how they agreed (needed for anyone but a client contact). */
export function contactInput(b: Record<string, unknown>): { contact: { email: string; name: string | null; organisation: string | null; brandIds: number[]; consentNote: string } } | { error: string } {
  const email = cleanEmail(b.email);
  if (!email) return { error: "That email address doesn't look right" };
  const consentNote = typeof b.consentNote === "string" ? b.consentNote.trim().slice(0, 300) : "";
  if (consentNote.length < 5) return { error: "Say how and when they agreed to get emails (e.g. \"Signed up at the ABTT show, 12 June\")" };
  const brandIds = [...new Set((Array.isArray(b.brandIds) ? b.brandIds : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!brandIds.length) return { error: "Choose which brand's emails they get" };
  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  return { contact: { email, name: str(b.name, 120), organisation: str(b.organisation, 160), brandIds, consentNote } };
}

/** May this contact be sent this brand's newsletter? Consent recorded (and confirmed, for website
 *  sign-ups), not unsubscribed, and on that brand's list. */
export function canReceive(c: { consentSource: string; confirmedAt: Date | string | null; unsubscribedAt: Date | string | null; brandIds: string | number[] }, brandId: number): boolean {
  if (c.unsubscribedAt) return false;
  if (!CONSENT_SOURCES.some(s => s.key === c.consentSource)) return false;
  if (!c.confirmedAt) return false;
  const ids = Array.isArray(c.brandIds) ? c.brandIds : brandIdsOf(c.brandIds);
  return ids.includes(brandId);
}

// ── Writing the email ────────────────────────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inline = (s: string) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
  .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, (_m, t, u) => `<a href="${u}" style="color:#1d4ed8">${t}</a>`);

/** The newsletter's text as email HTML. Simple marks only: "## " headings, "- " lists, **bold**,
 *  [words](https://link), blank lines between paragraphs. Everything else is shown as typed. */
export function bodyHtml(text: string): string {
  const blocks = text.replace(/\r/g, "").split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  return blocks.map(b => {
    if (b.startsWith("## ")) return `<h2 style="font-size:18px;margin:20px 0 8px">${inline(b.slice(3))}</h2>`;
    const lines = b.split("\n");
    if (lines.every(l => /^- /.test(l))) return `<ul style="padding-left:18px;margin:0 0 14px">${lines.map(l => `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`;
    return `<p style="margin:0 0 14px;line-height:1.5">${lines.map(inline).join("<br>")}</p>`;
  }).join("\n");
}

/** Why they get it, for the footer. */
export function reasonLine(source: string, brand: string): string {
  if (source === "soft_opt_in") return `You get this because you've worked with ${brand}.`;
  if (source === "website") return `You get this because you signed up on the ${brand} website.`;
  return `You get this because you asked to hear from ${brand}.`;
}

/** The whole email: the brand's strip, the body, and the footer with the unsubscribe link. */
export function newsletterEmail(o: { brand: string; color: string | null; subject: string; body: string; unsubscribeUrl: string; reason: string }): string {
  const strip = /^#[0-9a-f]{6}$/i.test(o.color ?? "") ? o.color : "#13203a";
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:620px">
<div style="background:${strip};color:#fff;padding:14px 18px;font-weight:bold;font-size:16px">${esc(o.brand)}</div>
<div style="padding:18px">
<h1 style="font-size:22px;margin:0 0 14px">${esc(o.subject)}</h1>
${bodyHtml(o.body)}
</div>
<div style="padding:14px 18px;border-top:1px solid #ddd;color:#5f626a;font-size:12px;line-height:1.5">
${esc(o.reason)} <a href="${esc(o.unsubscribeUrl)}" style="color:#5f626a">Unsubscribe</a> and you won't get any more.<br>
Production Solutions Group · privacy questions: ${PRIVACY_EMAIL} · ICO registration ${ICO_NUMBER}
</div></div>`;
}

/** The confirm-your-sign-up email (double opt-in). */
export function confirmEmail(brand: string, confirmUrl: string): { subject: string; html: string } {
  return {
    subject: `Confirm you'd like emails from ${brand}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px"><p>Thanks for signing up for news from ${esc(brand)}.</p><p><a href="${esc(confirmUrl)}" style="display:inline-block;background:#13203a;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Yes, send me emails</a></p><p style="color:#5f626a;font-size:12px">If you didn't sign up, ignore this email: you won't hear from us. Privacy questions: ${PRIVACY_EMAIL} · ICO registration ${ICO_NUMBER}</p></div>`,
  };
}

/** A plain page for the confirm and unsubscribe links (no scripts, nothing loaded from elsewhere). */
export function plainPage(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:Arial,sans-serif;background:#f4f5f7;color:#1a1d21;margin:0;padding:40px 16px}main{max-width:480px;margin:0 auto;background:#fff;padding:28px;border:1px solid #ddd}h1{font-size:20px;margin:0 0 12px}button{background:#13203a;color:#fff;border:0;padding:12px 20px;font-size:15px;cursor:pointer}p{line-height:1.5}</style></head>
<body><main><h1>${esc(title)}</h1>${body}</main></body></html>`;
}

/** An erased contact (right to be forgotten) keeps only a one-way fingerprint of their address, so an
 *  import of client contacts can't put them back on a list. */
export const erasedMark = (hashHex: string) => `erased:${hashHex}`;

/** A newsletter from the page: a subject line and the text. */
export function newsletterInput(b: Record<string, unknown>): { subject: string; body: string } | { error: string } {
  const subject = typeof b.subject === "string" ? b.subject.trim().replace(/\s+/g, " ").slice(0, 150) : "";
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 20000) : "";
  if (!subject) return { error: "Give it a subject line" };
  if (body.length < 20) return { error: "Write the newsletter first" };
  return { subject, body };
}
