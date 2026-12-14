// Calendar feed for Outlook and phones (14 Dec 2026): each person's Hub calendar as a subscribed .ics.
// Pure parts, shared with the tests.

export type FeedEvent = { id: string; type: string; title: string; production: string | null; startDate: string; endDate: string | null; notes?: string | null; venue?: string | null; href: string };

/** How far back and forward the feed reaches, in days (keeps the file small enough for Outlook). */
export const FEED_PAST_DAYS = 60;
export const FEED_AHEAD_DAYS = 550;

/** The secret in a feed link: 32 random bytes as hex. */
export const TOKEN_RE = /^[0-9a-f]{64}$/;
export const feedTokenKey = (hash: string) => `calendarFeed.token.${hash}`;
export const feedUserKey = (userId: number) => `calendarFeed.user.${userId}`;

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const ymd = (d: string) => d.slice(0, 10).replace(/-/g, "");
function nextDay(d: string) {
  const t = new Date(`${d.slice(0, 10)}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

/** Lines over 75 bytes fold onto a continuation line starting with a space (RFC 5545). */
export function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  for (const ch of line) {
    const limit = parts.length ? 74 : 75;
    if (enc.encode(cur + ch).length > limit) { parts.push(cur); cur = ch; } else cur += ch;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

/** Only entries inside the feed's window (by their own dates). */
export function inWindow<E extends { startDate: string; endDate: string | null }>(events: E[], now: Date): E[] {
  const from = new Date(now.getTime() - FEED_PAST_DAYS * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(now.getTime() + FEED_AHEAD_DAYS * 86_400_000).toISOString().slice(0, 10);
  return events.filter(e => (e.endDate ?? e.startDate).slice(0, 10) >= from && e.startDate.slice(0, 10) <= to);
}

/** The whole feed: every entry as an all-day event, linking back to the Hub. */
export function feedIcs(events: FeedEvent[], o: { origin: string; name: string; now: Date }): string {
  const stamp = o.now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Production Solutions Group//PSG Hub calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(`PSG Hub · ${o.name}`)}`, "X-WR-TIMEZONE:Europe/London", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"];
  for (const e of inWindow(events, o.now)) {
    const end = e.endDate && e.endDate.slice(0, 10) > e.startDate.slice(0, 10) ? e.endDate : e.startDate;
    const url = e.href.startsWith("http") ? e.href : `${o.origin}${e.href}`;
    const desc = [e.notes, e.production && !e.title.startsWith(e.production) ? e.production : null, url].filter(Boolean).join("\n");
    lines.push("BEGIN:VEVENT", `UID:${e.id}@hub.production-solutions.group`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.startDate)}`, `DTEND;VALUE=DATE:${ymd(nextDay(end))}`,
      `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(desc)}`, ...(e.venue ? [`LOCATION:${esc(e.venue)}`] : []), `URL:${url}`,
      "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
