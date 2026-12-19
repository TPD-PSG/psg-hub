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

// ---- Stage 3.1b: by event type (mock-up: "Awards: scripts, cue sheets and show-calling notes. Conferences: speaker
// slides, AV cues, streaming. Stands: stand plans, artwork sign-off, exhibitor packs. Same tab, set by the event type.")

export type Act = { id: string; name: string; kind: string; org: string; day: string; stage: string; lineCheck: string; start: string; end: string; slides: string; streamed: boolean; notes: string };
export type Cue = { id: string; day: string; ref: string; dept: string; cue: string; standby: string; script: string };
export type Artwork = { id: string; item: string; size: string; supplier: string; due: string; status: string };
export const ACT_KINDS = { artist: "Artist", speaker: "Speaker", host: "Host", presenter: "Presenter", other: "Other" } as const;
export const SLIDES = { none: "No slides", awaited: "Slides awaited", received: "Slides in", checked: "Slides checked" } as const;
export const ARTWORK_STATUS = { awaited: "Awaited", proof: "Proof to approve", approved: "Approved", printed: "Printed" } as const;
export const CUE_DEPTS = ["LX", "Sound", "VT", "Stage", "Host", "Streaming", "Other"] as const;

/** Which parts the type shows, and what they're called. */
export function typeParts(type: string): { title: string; parts: ("lineup" | "cues" | "artwork")[]; lineupLabel: string; defaultKind: keyof typeof ACT_KINDS } {
  switch (type) {
    case "outdoor": return { title: "Artists and stages", parts: ["lineup", "cues"], lineupLabel: "Artists", defaultKind: "artist" };
    case "conference": return { title: "Speakers, slides and AV cues", parts: ["lineup", "cues"], lineupLabel: "Speakers", defaultKind: "speaker" };
    case "awards": return { title: "Script, cues and presenters", parts: ["cues", "lineup"], lineupLabel: "Hosts and presenters", defaultKind: "presenter" };
    case "stand": return { title: "Stand plans, artwork and exhibitor packs", parts: ["artwork"], lineupLabel: "Line-up", defaultKind: "other" };
    default: return { title: "Line-up and cues", parts: ["lineup", "cues"], lineupLabel: "Line-up", defaultKind: "artist" };
  }
}

const okDay = (d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));
const optTime = (x: unknown, what: string): { error: string } | { t: string } => {
  if (x === "" || x == null) return { t: "" };
  const t = cleanTime(x);
  return t ? { t } : { error: `${what}: give a time like 13:30` };
};
const pickId = (o: Record<string, unknown>, used: { id: string }[]) => (typeof o.id === "string" && /^[a-z0-9]{4,16}$/.test(o.id) && !used.some(x => x.id === o.id) ? o.id : newId());

/** The line-up: up to 200, each with a name; times are real; sorted by day then start. */
export function cleanLineup(raw: unknown): { error: string } | { lineup: Act[] } {
  if (!Array.isArray(raw)) return { error: "The line-up is missing" };
  const out: Act[] = [];
  for (const r of raw.slice(0, 200)) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const name = s(o.name, 120);
    if (!name) { if (s(o.stage, 10) || s(o.start, 10)) return { error: "Every line-up entry needs a name" }; continue; }
    const t = [optTime(o.lineCheck, `${name}, line check`), optTime(o.start, `${name}, on`), optTime(o.end, `${name}, off`)];
    const bad = t.find(x => "error" in x);
    if (bad && "error" in bad) return { error: bad.error };
    const [lc, st, en] = t.map(x => ("t" in x ? x.t : ""));
    if (st && en && en <= st && en > "05:00") return { error: `${name}: off is before on` };
    out.push({
      id: pickId(o, out), name, kind: typeof o.kind === "string" && o.kind in ACT_KINDS ? o.kind : "other", org: s(o.org, 120),
      day: okDay(o.day) ? (o.day as string) : "", stage: s(o.stage, 80), lineCheck: lc, start: st, end: en,
      slides: typeof o.slides === "string" && o.slides in SLIDES ? o.slides : "none", streamed: o.streamed === true, notes: s(o.notes, 500),
    });
  }
  return { lineup: out.sort((a, b) => (a.day || "9").localeCompare(b.day || "9") || (a.start || "99").localeCompare(b.start || "99")) };
}

/** The cue sheet: up to 400 cues, in the order given (the running order), each with something to do. */
export function cleanCues(raw: unknown): { error: string } | { cues: Cue[] } {
  if (!Array.isArray(raw)) return { error: "The cue sheet is missing" };
  const out: Cue[] = [];
  for (const [i, r] of raw.slice(0, 400).entries()) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const cue = s(o.cue, 300), script = s(o.script, 3000), ref = s(o.ref, 20);
    if (!cue && !script && !ref) continue;
    if (!cue && !script) return { error: `Cue ${ref || i + 1}: say what happens, or add the script` };
    out.push({ id: pickId(o, out), day: okDay(o.day) ? (o.day as string) : "", ref, dept: (CUE_DEPTS as readonly string[]).includes(o.dept as string) ? (o.dept as string) : "Other", cue, standby: s(o.standby, 200), script });
  }
  return { cues: out };
}

/** Stand artwork to sign off: up to 100 items, each named; due is a real date. */
export function cleanArtwork(raw: unknown): { error: string } | { artwork: Artwork[] } {
  if (!Array.isArray(raw)) return { error: "The artwork list is missing" };
  const out: Artwork[] = [];
  for (const r of raw.slice(0, 100)) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const item = s(o.item, 160);
    if (!item) continue;
    if (o.due && !okDay(o.due)) return { error: `${item}: the due date isn't a date` };
    out.push({ id: pickId(o, out), item, size: s(o.size, 60), supplier: s(o.supplier, 120), due: okDay(o.due) ? (o.due as string) : "", status: typeof o.status === "string" && o.status in ARTWORK_STATUS ? o.status : "awaited" });
  }
  return { artwork: out };
}

/** A line-up entry as run sheet lines: its line check and its slot ("Act 1 line check", "Act 1 on stage"). */
export function actRows(a: Act): RunRow[] {
  const where = a.stage;
  const on = a.kind === "speaker" ? "speaks" : a.kind === "host" || a.kind === "presenter" ? "on" : "on stage";
  const out: RunRow[] = [];
  if (a.lineCheck) out.push({ id: newId(), time: a.lineCheck, what: `${a.name} ${a.kind === "speaker" ? "tech check" : "line check"}`, where, who: "Stage manager", notes: "" });
  if (a.start) out.push({ id: newId(), time: a.start, what: `${a.name} ${on}${a.end ? ` (to ${a.end})` : ""}`, where, who: "Stage manager", notes: "" });
  return out;
}

/** Things to chase, for the panel's header: slides not in, artwork not approved. */
export function typeChase(lineup: Act[], artwork: Artwork[]) {
  return { slides: lineup.filter(a => a.slides === "awaited").length, artwork: artwork.filter(a => a.status === "awaited" || a.status === "proof").length };
}

// ---- Stage 3.3: live issues on the day (mock-up "Live issues": time, issue, status; "Reported from phones with photos")
export const ISSUE_STATUS = { open: "Open", action: "Being dealt with", done: "Done" } as const;
export type IssueStatus = keyof typeof ISSUE_STATUS;

/** A new issue: what's wrong (needed), where; an error to show otherwise. */
export function cleanIssue(raw: unknown): { error: string } | { text: string; place: string | null } {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const text = s(o.text, 1000);
  if (!text) return { error: "Say what the issue is" };
  return { text, place: s(o.place, 120) || null };
}

/** When a phone says it saw the issue: its own time if within the last day and not ahead of now, else now. */
export function issueWhen(reportedAt: unknown, now = new Date()): Date {
  const t = typeof reportedAt === "string" ? Date.parse(reportedAt) : NaN;
  return Number.isFinite(t) && t <= now.getTime() + 60_000 && t >= now.getTime() - 864e5 ? new Date(Math.min(t, now.getTime())) : now;
}

/** Counts for the panel header: open, being dealt with. */
export function issueCounts(list: { status: string }[]) {
  return { open: list.filter(i => i.status === "open").length, action: list.filter(i => i.status === "action").length, done: list.filter(i => i.status === "done").length };
}

// ---- Stage 3.4: crew hours from phone sign-in (mock-up "Crew hours": today, this week, check).
// "Alerts: over 12 h a day (14 h max), 1 h meal break every 5 h, 20 min tea break once a session hits 3 h."
export const HOURS_RULES = { warn: 12 * 60, max: 14 * 60, teaAt: 180, teaMins: 20, mealEvery: 300, mealMins: 60 } as const;
export type Brk = { kind: "tea" | "meal"; at: number };

/** Minutes worked on one clock-in, from in to out (or to now while still signed in). */
export const workedMinutes = (inAt: number, outAt: number | null, now: number) => Math.max(0, Math.floor(((outAt ?? now) - inAt) / 60000));

/** While signed in: the break that's due, if any. A meal every 5 h since signing in or since the last meal break;
 * a tea break once the session hits 3 h, unless they've already had a break. `n` counts meals, for the alert key. */
export function breakDue(inAt: number, breaks: Brk[], now: number): { kind: "tea" | "meal"; n: number } | null {
  const meals = breaks.filter(b => b.kind === "meal" && b.at >= inAt).sort((a, b) => a.at - b.at);
  const lastMeal = meals.length ? meals[meals.length - 1].at : inAt;
  if (now - lastMeal >= HOURS_RULES.mealEvery * 60000) return { kind: "meal", n: meals.length + 1 };
  if (now - inAt >= HOURS_RULES.teaAt * 60000 && !breaks.some(b => b.at >= inAt)) return { kind: "tea", n: 1 };
  return null;
}

/** The Check column: worst first. */
export function hoursCheck(today: number, due: { kind: "tea" | "meal" } | null): { label: string; tone: "good" | "warn" | "bad" } {
  if (today >= HOURS_RULES.max) return { label: "Over 14 h max", tone: "bad" };
  if (today >= HOURS_RULES.warn) return { label: "Over 12 h · max 14", tone: "warn" };
  if (due?.kind === "meal") return { label: "Meal break due", tone: "warn" };
  if (due?.kind === "tea") return { label: "Tea break due", tone: "warn" };
  return { label: "OK", tone: "good" };
}

export const hm = (mins: number) => (mins % 60 ? `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")}` : `${mins / 60} h`);

/** Monday to Sunday around a day, as YYYY-MM-DD. */
export function weekOf(day: string): { from: string; to: string } {
  const d = new Date(`${day}T12:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  const mon = new Date(d.getTime() - back * 864e5);
  return { from: mon.toISOString().slice(0, 10), to: new Date(mon.getTime() + 6 * 864e5).toISOString().slice(0, 10) };
}
