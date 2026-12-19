// Events stage 3.1 (19 Dec 2026, mock-up "On the day"): run sheets, radio channels and site contacts. Pure rules.
export type RunRow = { id: string; time: string; what: string; where: string; who: string; notes: string };
export type Channel = { ch: number; label: string };
export type SiteContact = { contactId: number; radio: number | null };
export const RUN_STATUS = { draft: "Draft", ready: "Ready" } as const;

const s = (x: unknown, n: number) => (typeof x === "string" ? x.trim().slice(0, n) : "");
const newId = () => Math.random().toString(36).slice(2, 10);

/** "9:5", "0905", "9.05" → "09:05"; anything not a real time → null. */
export function cleanTime(x: unknown): string | null {
  const m = typeof x === "string" ? x.trim().match(/^(\d{1,2})[:.]?(\d{2})$/) : null;
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}` : null;
}

/** Up to 300 rows, each with a real time and something in What; kept in time order (rows at the same time keep
 *  the order given). Rows left blank are dropped. */
export function cleanRows(raw: unknown): { error: string } | { rows: RunRow[] } {
  if (!Array.isArray(raw)) return { error: "The run sheet is missing" };
  if (raw.length > 300) return { error: "Up to 300 lines on a run sheet" };
  const out: (RunRow & { i: number })[] = [];
  for (const [i, r] of raw.entries()) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const what = s(o.what, 200), where = s(o.where, 120), who = s(o.who, 120), notes = s(o.notes, 500);
    if (!what && !where && !who && !notes && !s(o.time, 10)) continue;
    const time = cleanTime(o.time);
    if (!time) return { error: `Line ${i + 1}: give a time like 13:30` };
    if (!what) return { error: `Line ${i + 1} (${time}): say what happens` };
    const id = typeof o.id === "string" && /^[a-z0-9]{4,16}$/.test(o.id) && !out.some(x => x.id === o.id) ? o.id : newId();
    out.push({ id, time, what, where, who, notes, i });
  }
  return { rows: out.sort((a, b) => a.time.localeCompare(b.time) || a.i - b.i).map(r => ({ id: r.id, time: r.time, what: r.what, where: r.where, who: r.who, notes: r.notes })) };
}

/** Radio channels: up to 16, numbers 1–99 used once each, in number order. */
export function cleanChannels(raw: unknown): { error: string } | { channels: Channel[] } {
  if (!Array.isArray(raw)) return { error: "Channels are missing" };
  const out: Channel[] = [];
  for (const r of raw.slice(0, 16)) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const label = s(o.label, 60);
    if (!label && (o.ch === "" || o.ch == null)) continue;
    const ch = Math.round(Number(o.ch));
    if (!(ch >= 1 && ch <= 99)) return { error: "A channel needs a number from 1 to 99" };
    if (!label) return { error: `Say what channel ${ch} is for` };
    if (out.some(x => x.ch === ch)) return { error: `Channel ${ch} is in twice` };
    out.push({ ch, label });
  }
  return { channels: out.sort((a, b) => a.ch - b.ch) };
}

/** Site contacts: the event's own contacts (ids checked against them), each with an optional radio channel. */
export function cleanSiteContacts(raw: unknown, contactIds: number[], channels: number[]): { error: string } | { siteContacts: SiteContact[] } {
  if (!Array.isArray(raw)) return { error: "Site contacts are missing" };
  const out: SiteContact[] = [];
  for (const r of raw.slice(0, 40)) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const contactId = Number(o.contactId);
    if (!contactIds.includes(contactId)) return { error: "Pick site contacts from the event's contacts" };
    if (out.some(x => x.contactId === contactId)) continue;
    const radio = o.radio === "" || o.radio == null ? null : Math.round(Number(o.radio));
    if (radio != null && !channels.includes(radio)) return { error: `Channel ${radio} isn't one of the event's radio channels` };
    out.push({ contactId, radio });
  }
  return { siteContacts: out };
}

/** What's on now and next on a run sheet, at a UK time "HH:MM" (for the Live view and phones). */
export function nowAndNext(rows: RunRow[], now: string) {
  let cur = -1;
  rows.forEach((r, i) => { if (r.time <= now) cur = i; });
  return { now: cur >= 0 ? rows[cur] : null, next: rows[cur + 1] ?? null };
}

/** "Saturday 12 June" for a run sheet's tab and print. */
export const dayLabel = (day: string, long = true) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", long ? { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" } : { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** The starter rows for a day with no run sheet yet, by phase (the team changes them). */
export function starterRows(phase: string): RunRow[] {
  const r = (time: string, what: string, where = "", who = "") => ({ id: newId(), time, what, where, who, notes: "" });
  if (phase === "Build" || phase === "De-rig") return [r("08:00", "Crew call, site briefing", "Production office", "Site manager"), r("13:00", "Lunch"), r("18:00", "End of day walk-round", "Site", "Site manager")];
  return [r("08:00", "Crew call, site briefing", "Production office", "Site manager"), r("10:45", "Doors / gates checklist", "", "Security lead"), r("11:00", "Doors / gates open", "", "All")];
}
