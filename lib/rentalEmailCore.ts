// Rentals website stage 5 (build plan 11 Dec 2026): the Friday offers email, the rules (no database
// here, so they can be tested on their own).
//
// - Drafted on Thursday for Friday 11:30 (UK time), approved by a named approver, sent from rentals@
//   through the Hub's Microsoft 365 a little at a time (Toby, 11 Dec 2026).
// - Who gets it: clients who hired in the last 12 months, plus people who ticked "send me the Friday
//   offers" on the website, less anyone who unsubscribed. Quote and hire emails carry on regardless.
// - Sections: this week's offers, kit they hired before, vans already going your way (stage 6), popular, new.
// - Every link goes through the Hub (to count clicks) and only ever to the PSG website, which then
//   marks a quote sent from it as coming from the email.
import { PRIVACY_EMAIL, ICO_NUMBER, bodyHtml } from "./marketingEmailCore.ts";
import { addDaysYmd, nextFriday, ukToday, ukWeekdayOf } from "./rentalOffersCore.ts";

export const SITE = () => (process.env.RENTALS_SITE_URL || "https://production-solutions.group").replace(/\/$/, "");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** A UK wall-clock time on a day (YYYY-MM-DD, "HH:MM") as a real instant, summer time included. */
export function ukTime(ymd: string, hm: string) {
  const [y, m, d] = ymd.split("-").map(Number), [h, mi] = hm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const shown = new Date(guess).toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hour12: false });
  const [sh, sm] = shown.split(":").map(Number);
  return new Date(guess - ((sh * 60 + sm) - (h * 60 + mi)) * 60_000);
}
/** When this week's email goes: the coming Friday at 11:30 (on a Friday before 11:30: today). */
export function fridaySendAt(now = new Date()) {
  const today = ukToday(now);
  if (ukWeekdayOf(now) === 4) { const t = ukTime(today, "11:30"); if (now < t) return t; }
  return ukTime(nextFriday(now), "11:30");
}
export const isThursday = (now = new Date()) => ukWeekdayOf(now) === 3;

export const defaultSubject = (maxPct: number | null) => (maxPct ? `This week's rental offers: up to ${maxPct}% off` : "This week's rental kit from PSG");
export const DEFAULT_INTRO = "Here's what's going cheap this week, what everyone's hiring and what's new in stock. Pick your dates on the website, add the kit to a basket and we'll come back with a final price.";

/** Who gets it: one entry per address (lower case), the first name found, less opt-outs. */
export function mergeRecipients(rows: { email: string | null | undefined; name?: string | null; clientId?: number | null; hired?: boolean }[], optedOut: Set<string>) {
  const out = new Map<string, { to: string; name: string | null; clientId: number | null; hired: boolean }>();
  for (const r of rows) {
    const to = (r.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || to.length > 200 || optedOut.has(to)) continue;
    const had = out.get(to);
    if (!had) out.set(to, { to, name: r.name?.trim() || null, clientId: r.clientId ?? null, hired: !!r.hired });
    else { had.name ??= r.name?.trim() || null; had.clientId ??= r.clientId ?? null; had.hired ||= !!r.hired; }
  }
  return [...out.values()];
}

/** Only links to the PSG website go through the click counter (never anywhere else). */
export function safeSiteLink(u: string | null, site = SITE()) {
  if (!u) return null;
  try {
    const url = new URL(u), base = new URL(site);
    return url.protocol === base.protocol && url.host === base.host ? url : null;
  } catch { return null; }
}
/** The website link with the email's marks on it, so a quote sent from there counts for the email. */
export function markedLink(u: URL, token: string) {
  const v = new URL(u.toString());
  v.searchParams.set("src", "friday");
  v.searchParams.set("ft", token);
  return v.toString();
}

export type EmailKit = { slug: string; name: string; photo: string | null; dayRate: number | null; offerPct?: number | null; offerTo?: string | null };
export type EmailVan = { day: string; town: string; postcode: string | null };
export type EmailContent = { offers: EmailKit[]; popular: EmailKit[]; newKit: EmailKit[]; offerFrom: string | null; offerTo: string | null; maxPct: number | null; vans?: EmailVan[]; vanPct?: number };

const shortDay = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function kitCards(kit: EmailKit[], link: (u: string) => string) {
  const cells = kit.slice(0, 6).map(k => {
    const url = link(`${SITE()}/rentals/item/${k.slug}`);
    const price = k.dayRate ? (k.offerPct ? `<s style="color:#8a8d94">${gbp(k.dayRate)}</s> <b>${gbp(Math.round(k.dayRate * (100 - k.offerPct)) / 100)} a day</b> · ${k.offerPct}% off` : `${gbp(k.dayRate)} a day`) : "Price on request";
    return `<td style="width:50%;padding:6px;vertical-align:top"><a href="${esc(url)}" style="color:#1a1d21;text-decoration:none;display:block;border:1px solid #e1e3e8">
${k.photo ? `<img src="${esc(k.photo)}" alt="" width="280" style="display:block;width:100%;height:160px;object-fit:contain;background:#fff">` : `<div style="height:60px;background:#f4f5f7"></div>`}
<div style="padding:10px"><div style="font-weight:bold">${esc(k.name)}</div><div style="font-size:13px;margin-top:4px">${price}</div></div></a></td>`;
  });
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(`<tr>${cells[i]}${cells[i + 1] ?? '<td style="width:50%"></td>'}</tr>`);
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${rows.join("")}</table>`;
}
const section = (title: string, lead: string, body: string) => `<div style="padding:8px 18px 14px"><h2 style="font-size:18px;margin:12px 0 4px">${esc(title)}</h2>${lead ? `<p style="margin:0 0 8px;color:#5f626a;font-size:13px">${lead}</p>` : ""}${body}</div>`;

/** The whole email for one person. link() wraps a website address in their click-counting link. */
export function fridayEmailHtml(o: {
  subject: string; intro: string; name: string | null; c: EmailContent; hiredBefore: EmailKit[];
  link: (u: string) => string; unsubscribeUrl: string; pixelUrl: string | null; reason: string;
}) {
  const first = o.name?.split(/\s+/)[0];
  const parts = [
    `<div style="background:#000c3b;color:#fff;padding:14px 18px;font-weight:bold;font-size:16px">PSG Rentals</div>`,
    `<div style="padding:18px 18px 4px"><h1 style="font-size:22px;margin:0 0 12px">${esc(o.subject)}</h1>${first ? `<p>Hello ${esc(first)},</p>` : ""}${bodyHtml(o.intro)}</div>`,
  ];
  if (o.c.offers.length) parts.push(section("This week's offers", `For hires from ${esc(shortDay(o.c.offerFrom!))} to ${esc(shortDay(o.c.offerTo!))}. <a href="${esc(o.link(`${SITE()}/rentals/offers`))}" style="color:#3d63ff">See all the offers</a>`, kitCards(o.c.offers, o.link)));
  if (o.hiredBefore.length) parts.push(section("You've hired before", "Free over the next 4 weeks.", kitCards(o.hiredBefore, o.link)));
  // Stage 6: vans already going somewhere, with the delivery discount
  if (o.c.vans?.length) parts.push(section("Vans already going your way", `${o.c.vanPct ?? 30}% off delivery when your kit can go on one. Pick "Van already going your way" in your basket when your hire starts that day or up to 3 days after.`,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:14px">${o.c.vans.slice(0, 8).map(v => `<tr><td style="padding:6px 0;border-bottom:1px solid #e1e3e8;width:110px;font-weight:bold">${esc(shortDay(v.day))}</td><td style="padding:6px 0;border-bottom:1px solid #e1e3e8">${esc(v.town)}${v.postcode ? ` (${esc(v.postcode)})` : ""}</td></tr>`).join("")}</table>
<p style="margin:8px 0 0"><a href="${esc(o.link(`${SITE()}/rentals/quote`))}" style="color:#3d63ff">Start a basket</a></p>`));
  if (o.c.popular.length) parts.push(section("What everyone's hiring", "", kitCards(o.c.popular, o.link)));
  if (o.c.newKit.length) parts.push(section("New in stock", "", kitCards(o.c.newKit, o.link)));
  parts.push(`<div style="padding:8px 18px 18px"><a href="${esc(o.link(`${SITE()}/rentals`))}" style="display:inline-block;background:#3d63ff;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Browse all the kit</a>
<p style="font-size:13px;color:#5f626a">Prices are guide prices, ex VAT. We confirm the final price, with delivery and any crew, before anything is booked. Questions? Just reply to this email.</p></div>`);
  parts.push(`<div style="padding:14px 18px;border-top:1px solid #ddd;color:#5f626a;font-size:12px;line-height:1.5">${esc(o.reason)} <a href="${esc(o.unsubscribeUrl)}" style="color:#5f626a">Unsubscribe from the Friday offers</a> (quote and hire emails carry on).<br>Production Solutions Group · privacy questions: ${PRIVACY_EMAIL} · ICO registration ${ICO_NUMBER}</div>`);
  if (o.pixelUrl) parts.push(`<img src="${esc(o.pixelUrl)}" alt="" width="1" height="1" style="display:block;border:0">`);
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:620px">${parts.join("\n")}</div>`;
}

/** Why they get it, in the footer. */
export const reasonFor = (hired: boolean) => (hired ? "You get this because you've hired kit from us in the last year." : "You get this because you asked for the Friday offers on our website.");

/** The subject and intro as typed: the error, or the cleaned values. */
export function emailInput(b: Record<string, unknown>): { subject?: string; intro?: string } | { error: string } {
  const out: { subject?: string; intro?: string } = {};
  if ("subject" in b) {
    const s = typeof b.subject === "string" ? b.subject.trim().replace(/\s+/g, " ").slice(0, 150) : "";
    if (!s) return { error: "Give it a subject line" };
    out.subject = s;
  }
  if ("intro" in b) {
    const t = typeof b.intro === "string" ? b.intro.trim().slice(0, 4000) : "";
    if (t.length < 10) return { error: "Write a line or two to start the email" };
    out.intro = t;
  }
  return out;
}

/** Can this email be sent now? (approved, and its time has come) */
export const isDue = (e: { status: string; sendAt: Date | string }, now = new Date()) => (e.status === "approved" || e.status === "sending") && new Date(e.sendAt) <= now;

/** The 12-month window for "hired in the last year". */
export const yearAgo = (now = new Date()) => new Date(`${addDaysYmd(ukToday(now), -365)}T00:00:00Z`);
