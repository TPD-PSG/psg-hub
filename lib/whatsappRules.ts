// WhatsApp numbers and message wording, pure so the tests can load them (1 Dec 2026). Same rules as
// x-over's: UK numbers written the UK way are turned into +44.

/** A UK or international mobile number as WhatsApp wants it (digits with the country code), or null. */
export function waNumber(raw: string | null | undefined): string | null {
  let n = (raw ?? "").replace(/\(0\)/g, "").replace(/[^\d+]/g, ""); // "+44 (0)7700…" drops the (0)
  if (!n) return null;
  if (n.startsWith("00")) n = `+${n.slice(2)}`;
  if (n.startsWith("0")) n = `+44${n.slice(1)}`;
  if (!n.startsWith("+")) return null;
  const digits = n.slice(1);
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

/** The values for the "hub_update" template: "{{1}}: {{2}}" then the Hub's own sign-off line.
 *  {{1}} is the heading, {{2}} the details and a link to open it in the Hub. */
export function templateParams(title: string, body: string | null | undefined, link: string | null | undefined, origin: string) {
  const url = link ? (link.startsWith("http") ? link : `${origin}${link}`) : origin;
  const details = (body ?? "").replace(/\s+/g, " ").trim();
  const room = 300 - url.length - 1;
  const text = details ? `${details.length > room ? `${details.slice(0, Math.max(0, room - 1))}…` : details} ${url}` : url;
  return [title.replace(/\s+/g, " ").trim().slice(0, 60), text.slice(0, 300)];
}

/** The start of this month in UK time (the monthly limit resets then). */
export function ukMonthStart(now = new Date()) {
  const ym = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit" }).format(now);
  const guess = new Date(`${ym}-01T00:00:00Z`);
  // Midnight UK time is 23:00 UTC the day before in summer
  const ukHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hour12: false }).format(guess));
  return new Date(guess.getTime() - (ukHour === 1 ? 3600_000 : 0));
}

// ── Crew availability by WhatsApp (12 Dec 2026) ──────────────────────────────────────────────
// Only for last-minute jobs: the PM ticks "Also send by WhatsApp" on Ask people (off by default).
// Template "crew_availability" (WHATSAPP_CREW_TEMPLATE): {{1}} the job, {{2}} when, {{3}} their link,
// and three quick-reply buttons: Yes, I'm free / Can't do it / Stop WhatsApps. Each button carries a
// payload so a tap comes straight back to the Hub (app/api/crew-offer/whatsapp).

/** WhatsApp template values can't hold new lines, tabs or runs of 4+ spaces. */
const oneLine = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** The three values for "crew_availability". */
export function crewOfferParams(job: string, when: string, link: string) {
  return [oneLine(job, 160), oneLine(when, 120), link];
}

/** What each button sends back when tapped: the offer's private token and the answer, or stop. */
export const crewButtonPayloads = (token: string, crewId: number) => [`offer:${token}:yes`, `offer:${token}:no`, `stop:${crewId}`];

export type CrewReply = { kind: "offer"; token: string; answer: "available" | "unavailable" } | { kind: "stop"; crewId: number };
/** Read a button's payload back (anything else is null). */
export function parseCrewReply(payload: unknown): CrewReply | null {
  if (typeof payload !== "string") return null;
  let m = /^offer:([A-Za-z0-9_-]{20,64}):(yes|no)$/.exec(payload);
  if (m) return { kind: "offer", token: m[1], answer: m[2] === "yes" ? "available" : "unavailable" };
  m = /^stop:(\d{1,9})$/.exec(payload);
  return m ? { kind: "stop", crewId: Number(m[1]) } : null;
}

/** The crew who tapped Stop WhatsApps, kept as a list of crew ids in a Hub setting. */
export function readStopped(value: string | null | undefined): number[] {
  try {
    const v = JSON.parse(value ?? "[]");
    return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : [];
  } catch { return []; }
}

/** Meta signs each webhook call: "sha256=" + HMAC-SHA256 of the raw body with the app secret. */
export async function signatureOk(rawBody: string, header: string | null, secret: string) {
  if (!header?.startsWith("sha256=") || !secret) return false;
  const { createHmac, timingSafeEqual } = await import("crypto");
  const want = Buffer.from(createHmac("sha256", secret).update(rawBody).digest("hex"));
  const got = Buffer.from(header.slice(7));
  return want.length === got.length && timingSafeEqual(want, got);
}
