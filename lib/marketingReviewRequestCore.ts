// Marketing stage 3c (6 Dec 2026): asking clients for a Google review, kept free of the database so
// tests can check it. When a job is complete, a hire is returned or a production closes, the Hub
// drafts a request to the record's client contact. The brand's approver checks it and presses Send;
// nothing goes without them. Rules: real clients only, never an incentive or a nudge towards good
// stars, nobody asked twice in 90 days, and never anyone who has unsubscribed from our emails.
import { PRIVACY_EMAIL, ICO_NUMBER } from "./marketingEmailCore.ts";

export const REQUEST_STATUSES = [
  { key: "draft", label: "Waiting for the approver", color: "#f59e0b" },
  { key: "sent", label: "Sent", color: "#10b981" },
  { key: "skipped", label: "Not sent", color: "#6b7280" },
  { key: "failed", label: "Couldn't send", color: "#ef4444" },
] as const;
export const requestStatus = (k: string) => REQUEST_STATUSES.find(s => s.key === k) ?? REQUEST_STATUSES[0];

export const SOURCES = [
  { key: "job", label: "Job complete" },
  { key: "hire", label: "Hire returned" },
  { key: "production", label: "Production closed" },
] as const;
export type RequestSource = (typeof SOURCES)[number]["key"];
export const sourceLabel = (k: string) => SOURCES.find(s => s.key === k)?.label ?? k;

export const LOOK_BACK_DAYS = 14; // records closed in the last fortnight are offered
export const ASK_AGAIN_DAYS = 90; // nobody is asked twice within this

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v: string | null | undefined) => { const e = (v ?? "").trim().toLowerCase(); return EMAIL.test(e) ? e : null; };

type Person = { name: string | null; email: string | null; role?: string | null };
/** Who to ask: the record's named client contact first, then the client company's contacts, then
 *  the email typed on the record. People with "accounts" or "finance" roles are passed over. */
export function pickContact(o: { recordContacts?: Person[]; clientContacts?: Person[]; fallback?: Person | null }): { name: string | null; email: string } | null {
  const notAccounts = (p: Person) => !/account|finance|invoice|billing|purchas/i.test(p.role ?? "");
  const lists = [(o.recordContacts ?? []).filter(p => !p.role || /client|producer|production|manager/i.test(p.role)), (o.clientContacts ?? []).filter(notAccounts), o.fallback ? [o.fallback] : []];
  for (const list of lists) for (const p of list) { const e = clean(p.email); if (e) return { name: p.name?.trim() || null, email: e }; }
  return null;
}

export const firstName = (name: string | null) => (name ?? "").trim().split(/\s+/)[0] || "there";

/** The words of the request, which the approver can change. No incentive, no hint about stars. */
export function defaultText(o: { name: string | null; brand: string; what: string }): { subject: string; body: string } {
  return {
    subject: `Thank you from ${o.brand}`,
    body: `Hi ${firstName(o.name)},\n\nThank you for working with ${o.brand} on ${o.what}. We hope it all went well.\n\nIf you have a minute, a short Google review would help other people find us. Whatever you think, we'd value your honest words.\n\nThank you again,\n${o.brand}`,
  };
}

/** The request from the page: a subject and some text. */
export function requestInput(b: Record<string, unknown>): { subject: string; body: string } | { error: string } {
  const subject = typeof b.subject === "string" ? b.subject.trim().replace(/\s+/g, " ").slice(0, 150) : "";
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 5000) : "";
  if (!subject) return { error: "Give it a subject line" };
  if (body.length < 20) return { error: "Write the message first" };
  if (/(discount|voucher|gift card|prize|free (hire|drink|ticket)|in return for|5[- ]star|five[- ]star)/i.test(`${subject} ${body}`)) return { error: "Reviews can't be asked for with an offer, or for a particular number of stars (Google's rules): take that out" };
  return { subject, body };
}

/** Was this person asked recently, or have they said no to our emails? */
export function blocked(o: { lastAskedAt: Date | null; unsubscribed: boolean; now?: Date }): string | null {
  if (o.unsubscribed) return "They've unsubscribed from our emails";
  if (o.lastAskedAt && (o.now ?? new Date()).getTime() - o.lastAskedAt.getTime() < ASK_AGAIN_DAYS * 86400e3) return `Asked for a review in the last ${ASK_AGAIN_DAYS} days`;
  return null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The email: the brand's strip, the message, and one button to the brand's Google review page. */
export function requestEmail(o: { brand: string; color: string | null; body: string; reviewUrl: string }): string {
  const strip = /^#[0-9a-f]{6}$/i.test(o.color ?? "") ? o.color : "#13203a";
  const paras = o.body.replace(/\r/g, "").split(/\n\s*\n/).map(p => `<p style="margin:0 0 14px;line-height:1.5">${esc(p.trim()).replace(/\n/g, "<br>")}</p>`).join("\n");
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:600px">
<div style="background:${strip};color:#fff;padding:14px 18px;font-weight:bold;font-size:16px">${esc(o.brand)}</div>
<div style="padding:18px">
${paras}
<p style="margin:18px 0"><a href="${esc(o.reviewUrl)}" style="display:inline-block;background:#13203a;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Leave a Google review</a></p>
</div>
<div style="padding:14px 18px;border-top:1px solid #ddd;color:#5f626a;font-size:12px;line-height:1.5">
You get this once, because you worked with ${esc(o.brand)}. Production Solutions Group · privacy questions: ${PRIVACY_EMAIL} · ICO registration ${ICO_NUMBER}
</div></div>`;
}

/** A Google review link the Hub will put in an email. */
export const validReviewUrl = (u: unknown): u is string => typeof u === "string" && /^https:\/\/(g\.page|search\.google\.com|www\.google\.[a-z.]+|maps\.app\.goo\.gl|g\.co)\//.test(u.trim());
