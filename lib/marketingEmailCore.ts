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
  { key: "preferences", label: "Chose on their email preferences page" },
  { key: "app", label: "Used or asked about one of our apps (soft opt-in: could say no on the form)" },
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
  if (source === "app") return `You get this because you use or asked about ${brand}.`;
  return `You get this because you asked to hear from ${brand}.`;
}

/** The whole email: the brand's strip, the body, and the footer with the unsubscribe link. */
export function newsletterEmail(o: { brand: string; color: string | null; subject: string; body: string; unsubscribeUrl: string; reason: string; preferencesUrl?: string }): string {
  const strip = /^#[0-9a-f]{6}$/i.test(o.color ?? "") ? o.color : "#13203a";
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:620px">
<div style="background:${strip};color:#fff;padding:14px 18px;font-weight:bold;font-size:16px">${esc(o.brand)}</div>
<div style="padding:18px">
<h1 style="font-size:22px;margin:0 0 14px">${esc(o.subject)}</h1>
${bodyHtml(o.body)}
</div>
<div style="padding:14px 18px;border-top:1px solid #ddd;color:#5f626a;font-size:12px;line-height:1.5">
${esc(o.reason)} ${o.preferencesUrl ? `<a href="${esc(o.preferencesUrl)}" style="color:#5f626a">Choose which emails you get</a>, or <a href="${esc(o.unsubscribeUrl)}" style="color:#5f626a">unsubscribe</a> from everything.` : `<a href="${esc(o.unsubscribeUrl)}" style="color:#5f626a">Unsubscribe</a> and you won't get any more.`}<br>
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

// ── PSG mailing list stage 1 (19 Dec 2026): one PSG list, two sections ─────────────────────────────
// PSG news = the brands that aren't apps (PSG, TWS, Rentals & Crew…); Apps = the app brands, each
// with its own tick. A contact's brandIds are their ticks, so a newsletter still goes to one brand's
// ticked people. People choose for themselves on a preferences page reached from every email.

type PrefBrand = { id: number; name: string; isApp: boolean };

/** The two sections of the preferences page, in the order given (active brands only, by the caller). */
export function preferenceSections<B extends PrefBrand>(brands: B[]): { psg: B[]; apps: B[] } {
  return { psg: brands.filter(b => !b.isApp), apps: brands.filter(b => b.isApp) };
}

/** The ticks sent from the preferences page, kept to the brands it showed. Brands the page didn't show
 *  (switched-off ones) stay as they were. */
export function chosenBrandIds(sent: unknown[], shown: number[], had: number[]): number[] {
  const picked = new Set(sent.map(Number).filter(n => shown.includes(n)));
  return [...new Set([...had.filter(id => !shown.includes(id)), ...picked])].sort((a, b) => a - b);
}

/** The preferences page itself: plain HTML, no scripts. Ticks grouped under PSG news and Apps news,
 *  a Save button, and a separate Unsubscribe from everything button. */
export function preferencesPage(o: { email: string; token: string; ticked: number[]; sections: { psg: PrefBrand[]; apps: PrefBrand[] }; unsubscribed: boolean; saved?: boolean }): string {
  const box = (b: PrefBrand) => `<label style="display:block;margin:6px 0"><input type="checkbox" name="b" value="${b.id}"${o.ticked.includes(b.id) && !o.unsubscribed ? " checked" : ""}> ${esc(b.name)}</label>`;
  const section = (title: string, hint: string, list: PrefBrand[]) => list.length ? `<h2 style="font-size:16px;margin:20px 0 4px">${esc(title)}</h2><p style="margin:0 0 6px;color:#5f626a;font-size:13px">${esc(hint)}</p>${list.map(box).join("")}` : "";
  const note = o.saved ? `<p style="background:#ecfdf5;border:1px solid #a7f3d0;padding:10px">Saved.${o.unsubscribed ? " You won't get any of our marketing emails." : ""}</p>` : o.unsubscribed ? `<p style="background:#fef3c7;border:1px solid #fde68a;padding:10px">You're unsubscribed from everything. Tick what you'd like and save to hear from us again.</p>` : "";
  return plainPage("Your email choices", `${note}<p>For ${esc(o.email)}. Tick the news you'd like from Production Solutions Group.</p>
<form method="post"><input type="hidden" name="t" value="${esc(o.token)}">
${section("PSG news", "Our production, workshop, rentals and crew news.", o.sections.psg)}
${section("Apps news", "New features and tips for PSG's apps. Tick only the apps you use.", o.sections.apps)}
<p style="margin-top:20px"><button>Save my choices</button></p></form>
<form method="post" style="margin-top:12px"><input type="hidden" name="t" value="${esc(o.token)}"><input type="hidden" name="all" value="off"><button style="background:#fff;color:#1a1d21;border:1px solid #bbb">Unsubscribe from everything</button></form>
<p style="color:#5f626a;font-size:13px;margin-top:20px">Changes work at once. Privacy questions: ${PRIVACY_EMAIL} · ICO registration ${ICO_NUMBER}</p>`);
}

// ── PSG mailing list stage 2 (19 Dec 2026): contacts sent in by the apps ─────────────────────────────
// Each app sends the people who book a demo, sign up, start a trial or pay (soft opt-in: the form showed a
// "Don't send me PSG app news" box), and newsletter-only sign-ups (double opt-in). Contract: docs/MAILING_LIST_FEED.md

export const APP_SOURCES = [
  { key: "demo", label: "demo request" },
  { key: "signup", label: "sign-up" },
  { key: "trial", label: "trial" },
  { key: "customer", label: "customer" },
  { key: "newsletter", label: "newsletter sign-up" },
  { key: "asked", label: "said yes in the app" },
] as const;
export type AppSource = (typeof APP_SOURCES)[number]["key"];

/** The Railway variable holding an app's secret for sending contacts in: "stage-door" → MAILING_LIST_TOKEN_STAGE_DOOR. */
export const appTokenEnv = (appKey: string) => `MAILING_LIST_TOKEN_${appKey.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;

/** existing: someone already in the app before the box was on its forms (mailing list stage 5). They only join with a
 *  work address; personal addresses are asked in the app instead, never by email (Toby, 19 Dec 2026). */
export type AppContact = { email: string; name: string | null; organisation: string | null; source: AppSource; optOut: boolean; existing: boolean };

/** Free personal email services. An address at one of these is a person, not a company, so the stricter UK rules for
 *  marketing email apply. Apps keep a copy of this list (lib/mailing-list/rules.ts); the Hub's is the one that counts. */
export const PERSONAL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "hotmail.com", "hotmail.co.uk", "outlook.com", "outlook.co.uk", "live.com", "live.co.uk",
  "msn.com", "yahoo.com", "yahoo.co.uk", "ymail.com", "rocketmail.com", "aol.com", "aol.co.uk", "icloud.com", "me.com",
  "mac.com", "btinternet.com", "btopenworld.com", "sky.com", "talktalk.net", "virginmedia.com", "ntlworld.com",
  "blueyonder.co.uk", "tiscali.co.uk", "plus.net", "protonmail.com", "proton.me", "pm.me", "gmx.com", "gmx.co.uk",
  "mail.com", "zoho.com", "fastmail.com", "hey.com", "tutanota.com", "yandex.com",
]);
export const isPersonalEmail = (email: string) => PERSONAL_DOMAINS.has(email.toLowerCase().split("@").pop() ?? "");

/** One contact from an app, checked. optOut = they ticked "Don't send me PSG app news": nothing is saved. */
export function appContactInput(b: unknown): AppContact | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const email = cleanEmail(o.email);
  if (!email) return { error: "bad email" };
  const source = APP_SOURCES.find(s => s.key === o.source)?.key;
  if (!source) return { error: "source must be demo, signup, trial, customer, newsletter or asked" };
  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  return { email, name: str(o.name, 120), organisation: str(o.organisation, 160), source, optOut: o.optOut === true, existing: o.existing === true && source !== "asked" && source !== "newsletter" };
}

export type AppContactResult = "added" | "app_added" | "already" | "confirm_sent" | "opted_out" | "unsubscribed" | "erased" | "personal" | "invalid";

/** What happens to a contact an app sends, given who's already on the list. Never puts back anyone who
 *  unsubscribed or was erased; a newsletter-only sign-up confirms by email first. */
export function appContactPlan(c: AppContact, had: { unsubscribedAt: Date | string | null; confirmedAt: Date | string | null; brandIds: string } | null, erased: boolean, brandId: number):
  { result: "opted_out" | "unsubscribed" | "erased" | "already" | "confirm" | "personal" } | { result: "create" } | { result: "add"; confirmNow: boolean } {
  if (c.optOut) return { result: "opted_out" };
  if (erased) return { result: "erased" };
  if (had?.unsubscribedAt) return { result: "unsubscribed" };
  if (c.existing && isPersonalEmail(c.email)) return { result: "personal" }; // asked in the app instead, never by email
  if (c.source === "newsletter") return had?.confirmedAt && brandIdsOf(had.brandIds).includes(brandId) ? { result: "already" } : { result: "confirm" };
  if (!had) return { result: "create" };
  if (had.confirmedAt && brandIdsOf(had.brandIds).includes(brandId)) return { result: "already" };
  return { result: "add", confirmNow: !had.confirmedAt };
}
