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
