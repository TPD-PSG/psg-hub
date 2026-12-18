// TV screens (14 Dec 2026): the rules, with no database, so the tests and the TV page share them.

export const PLACES = [
  { key: "office", label: "PSG London" },
  { key: "psg_stoke", label: "PSG Stoke" },
  { key: "stoke", label: "The Workshop Stoke" },
  { key: "yard", label: "The yard" },
  { key: "unit2", label: "Unit 2" },
] as const;
export type PlaceKey = (typeof PLACES)[number]["key"];
export const isPlace = (v: unknown): v is PlaceKey => PLACES.some(p => p.key === v);
/** The PSG offices: the only places a screen may show money. */
export const OFFICES: readonly string[] = ["office", "psg_stoke"];
export const isOffice = (place: string | null | undefined) => OFFICES.includes(place ?? "");
export const placeLabel = (k: string) => PLACES.find(p => p.key === k)?.label ?? k;

/** Pages only a PSG office screen can have (and only an admin can add). */
export const officeOnlyPage = (k: string) => TV_PAGES.some(p => p.key === k && "officeOnly" in p && p.officeOnly);

/** Every page a screen can show. `ready: false` ones are listed in Admin but come in a later stage. */
export const TV_PAGES = [
  { key: "welcome", label: "Welcome", note: "Company logo, the date and a big clock", ready: true },
  { key: "today", label: "Today & this week", note: "Shows, key dates, get-ins and get-outs", ready: true },
  { key: "crew", label: "Crew & staff out", note: "Who's on which job today, who's on leave", ready: true },
  { key: "builds", label: "TWS builds", note: "Builds by stage, due dates, late ones in red", ready: true },
  { key: "yard", label: "Yard & storage", note: "Vans and deliveries, storage bookings in and out", ready: true },
  { key: "hs", label: "H&S notices", note: "Open incidents and actions, checks due", ready: true },
  { key: "announcements", label: "Announcements", note: "A message typed for this screen", ready: true },
  { key: "whatsnew", label: "What's new", note: "The latest Hub release notes", ready: true },
  { key: "needs", label: "Needs you", note: "Team-wide items only, never anyone's own", ready: true },
  { key: "money", label: "Money", note: "PSG London and PSG Stoke office screens only, if ticked", ready: true, officeOnly: true },
  { key: "apps", label: "Apps", note: "PSG's apps: up or down, customers, items waiting (income only if money is ticked). PSG offices only", ready: true, officeOnly: true },
] as const;
export type TvPageKey = (typeof TV_PAGES)[number]["key"];
export const isTvPage = (v: unknown): v is TvPageKey => TV_PAGES.some(p => p.key === v);

/** "07:30" → minutes after midnight, or null. */
export function hm(v: unknown): number | null {
  const m = typeof v === "string" ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v.trim()) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Minutes after midnight in London at this moment. */
export function londonMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const n = (t: string) => Number(parts.find(p => p.type === t)?.value ?? 0);
  return n("hour") * 60 + n("minute");
}

/** Out of hours? Day hours may run past midnight (e.g. 18:00 to 02:00 for a get-out night). Same start and end = always on. */
/** Seasonal effects on a screen: the whole time, a short fall now and then, or never. */
export const SEASONAL = [
  { key: "always", label: "All the time" },
  { key: "limited", label: "Now and then (a short fall every 15 minutes)" },
  { key: "off", label: "Off" },
] as const;
export type SeasonalMode = (typeof SEASONAL)[number]["key"];
export const seasonalMode = (v: unknown): SeasonalMode => (SEASONAL.some(o => o.key === v) ? (v as SeasonalMode) : "limited");
/** How often a "limited" screen has its short fall. */
export const SEASONAL_EVERY_MS = 15 * 60e3;

export function isNight(dayStart: string, dayEnd: string, now: Date): boolean {
  const s = hm(dayStart), e = hm(dayEnd);
  if (s == null || e == null || s === e) return false;
  const t = londonMinutes(now);
  return s < e ? t < s || t >= e : t < s && t >= e;
}

/** The ids in a JSON list, tidied. */
export function idList(json: string | null | undefined): number[] {
  try { const v = JSON.parse(json ?? "[]"); return Array.isArray(v) ? [...new Set(v.map(Number).filter(n => Number.isInteger(n) && n > 0))] : []; } catch { return []; }
}

/** The page keys in a JSON list, known ones only, no repeats; money only on a PSG office screen if ticked. */
export function pageList(json: string | null | undefined, place?: string, showMoney?: boolean): TvPageKey[] {
  let v: unknown;
  try { v = JSON.parse(json ?? "[]"); } catch { v = []; }
  const keys = Array.isArray(v) ? [...new Set(v.filter(isTvPage))] : [];
  return keys.filter(k => (k !== "money" || (isOffice(place) && showMoney === true)) && (k !== "apps" || isOffice(place)));
}

/** Check and tidy a screen from the Admin form. Returns an error message, or the fields to save. */
export function screenFields(b: Record<string, unknown>, partial = false): { error: string } | { data: Record<string, unknown> } {
  const d: Record<string, unknown> = {};
  if (!partial || "name" in b) {
    const n = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
    if (!n) return { error: "Give the screen a name, e.g. Workshop floor" };
    d.name = n;
  }
  if (!partial || "place" in b) {
    if (!isPlace(b.place)) return { error: "Pick where the screen is" };
    d.place = b.place;
  }
  if ("entityId" in b) {
    const id = b.entityId == null || b.entityId === "" ? null : Number(b.entityId);
    if (id !== null && !(Number.isInteger(id) && id > 0)) return { error: "Pick a company look" };
    d.entityId = id;
  }
  if ("secondsPerPage" in b) {
    const s = Number(b.secondsPerPage);
    if (!Number.isFinite(s) || s < 5 || s > 600) return { error: "Seconds per page must be between 5 and 600" };
    d.secondsPerPage = Math.round(s);
  }
  for (const k of ["dayStart", "dayEnd"] as const) {
    if (k in b) {
      if (hm(b[k]) == null) return { error: "Day hours must be times like 07:00" };
      d[k] = String(b[k]).trim();
    }
  }
  if ("showMoney" in b) d.showMoney = b.showMoney === true;
  if ("seasonal" in b) {
    if (!SEASONAL.some(o => o.key === b.seasonal)) return { error: "Pick how the seasonal effects show" };
    d.seasonal = b.seasonal as string;
  }
  if ("pages" in b) {
    if (!Array.isArray(b.pages)) return { error: "Pick the pages" };
    const keys = [...new Set(b.pages.filter(isTvPage))];
    if (!keys.length) return { error: "Pick at least one page" };
    d.pages = JSON.stringify(keys);
  }
  if ("managerIds" in b) {
    if (!Array.isArray(b.managerIds)) return { error: "Pick the people who look after it" };
    d.managerIds = JSON.stringify([...new Set(b.managerIds.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 20));
  }
  if ("active" in b) d.active = b.active === true;
  return { data: d };
}

/** Money never shows away from the office: a screen moved elsewhere loses the tick. */
export function moneyAllowed(place: string, showMoney: boolean) {
  return isOffice(place) && showMoney;
}

// ── Stage 2 (14 Dec 2026): Today & this week, Crew & staff out ─────────────────────────────────────

/** A day in London as YYYY-MM-DD. */
export const londonDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** Today and the six days after it, as YYYY-MM-DD. */
export function weekFrom(now: Date): string[] {
  const start = Date.parse(`${londonDay(now)}T12:00:00Z`);
  return Array.from({ length: 7 }, (_, i) => new Date(start + i * 86400e3).toISOString().slice(0, 10));
}

/** "Today", "Tomorrow", else "Wednesday 16 Dec". */
export function dayLabel(day: string, week: string[]): string {
  if (day === week[0]) return "Today";
  if (day === week[1]) return "Tomorrow";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "short" });
}

export type TvMark = "in" | "out" | "show" | "date";
/** One thing on a show's day: a key date, a tour get-in, a run ("day 3 of 10"). */
export type TvItem = { what: string; mark: TvMark; dayOf: string | null };
/** One box per show per day (18 Dec 2026, Toby): everything it has on, and tonight's performances with times. */
export type TvLine = { show: string; venue: string | null; mark: TvMark; color: string | null; pencil: boolean; items: TvItem[]; perf: string | null };
/** `perf`: that day's performances with times ("Matinee 14:30 · Evening 19:30"), for type "perf" dates. */
export type TvDate = { show: string; what: string; type: string; venue: string | null; color: string | null; pencil: boolean; from: string; to: string; perf?: string };

const IN_TYPES = new Set(["load_in", "fit_up"]);
const OUT_TYPES = new Set(["get_out"]);
const SHOW_TYPES = new Set(["performance", "preview", "press_night"]);
export const markOf = (type: string): TvMark => (IN_TYPES.has(type) ? "in" : OUT_TYPES.has(type) ? "out" : SHOW_TYPES.has(type) ? "show" : "date");

/**
 * The week, day by day. A date that lasts several days (a rehearsal period, a run) shows on its first
 * day, and on Today while it's going on ("day 3 of 10"); get-ins and get-outs come first each day.
 */
export function buildWeek(dates: TvDate[], week: string[]) {
  const order: Record<TvMark, number> = { in: 0, out: 1, show: 2, date: 3 };
  const len = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400e3) + 1;
  return week.map(day => {
    const boxes = new Map<string, TvLine>();
    for (const d of dates) {
      if (day < d.from || day > d.to) continue;
      const box = boxes.get(d.show) ?? { show: d.show, venue: d.venue, mark: "date" as TvMark, color: d.color, pencil: d.pencil, items: [], perf: null };
      box.venue ??= d.venue;
      box.color ??= d.color;
      box.pencil = box.pencil && d.pencil;
      if (d.type === "perf") { box.perf = d.perf ?? null; if (order.show < order[box.mark]) box.mark = "show"; boxes.set(d.show, box); continue; }
      const first = day === d.from;
      if (!first && day !== week[0]) continue;
      const total = len(d.from, d.to);
      const mark = markOf(d.type);
      box.items.push({ what: d.what, mark, dayOf: total > 1 ? `day ${len(d.from, day)} of ${total}` : null });
      if (order[mark] < order[box.mark]) box.mark = mark;
      boxes.set(d.show, box);
    }
    const lines = [...boxes.values()].map(b => ({
      ...b,
      // With tonight's times showing, a long run's "Playing, day 3 of 30" says nothing more
      items: b.items.filter(i => !(b.perf && i.mark === "show" && i.dayOf)).sort((x, y) => order[x.mark] - order[y.mark]),
    }));
    lines.sort((a, b) => order[a.mark] - order[b.mark] || a.show.localeCompare(b.show));
    return { day, label: dayLabel(day, week), lines };
  });
}

export type TvPerson = { name: string; role: string | null; pencil: boolean };
export type TvJob = { label: string; people: TvPerson[] };
/** Crew and staff at work today, by job (biggest first), and staff off. */
export function buildCrew(work: { job: string; group: string; name: string; role: string | null; pencil: boolean }[], off: { name: string; note: string | null }[]) {
  const jobs = new Map<string, TvJob>();
  for (const w of work) {
    const j = jobs.get(w.group) ?? { label: w.job, people: [] };
    if (!j.people.some(p => p.name === w.name)) j.people.push({ name: w.name, role: w.role, pencil: w.pencil });
    jobs.set(w.group, j);
  }
  const list = [...jobs.values()].map(j => ({ ...j, people: j.people.sort((a, b) => Number(a.pencil) - Number(b.pencil) || a.name.localeCompare(b.name)) }))
    .sort((a, b) => b.people.length - a.people.length || a.label.localeCompare(b.label));
  const seen = new Set<string>();
  const offList = off.filter(o => (seen.has(o.name) ? false : (seen.add(o.name), true))).sort((a, b) => a.name.localeCompare(b.name));
  return { jobs: list, people: new Set(work.map(w => w.name)).size, off: offList };
}

// ── Stage 3 (14 Dec 2026): TWS builds, Yard & storage ──────────────────────────────────────────────

export type TvBuild = { number: string; title: string; sub: string | null; stage: string | null; open: string[]; due: string | null; late: boolean; soon: boolean };
/** Builds in order: late first, then by due date, then those with no date. */
export function sortBuilds(builds: TvBuild[]) {
  return [...builds].sort((a, b) => Number(b.late) - Number(a.late) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.number.localeCompare(b.number));
}
/** Late: past its due date and not yet finished; soon: due in the next seven days. */
export function dueState(due: string | null, stage: string | null, week: string[]) {
  const done = stage === "finished" || stage === "delivery";
  return { late: !!due && due < week[0] && !done, soon: !!due && due >= week[0] && due <= week[6] && !done };
}

/** Which storage a screen shows: the yard's containers, Unit 2's inside spaces, or both. */
export function storageSites(place: string): { yard: boolean; unit2: boolean } {
  if (place === "yard") return { yard: true, unit2: false };
  if (place === "unit2") return { yard: false, unit2: true };
  return { yard: true, unit2: true };
}

// ── Stage 4 (14 Dec 2026): Announcements, H&S notices, What's new, Needs you ───────────────────────

export const ANNOUNCE_MAX = 280;
/** How long an announcement stays up. */
export const ANNOUNCE_FOR = [
  { key: "today", label: "Until the end of today" },
  { key: "3days", label: "For 3 days" },
  { key: "week", label: "For a week" },
  { key: "removed", label: "Until I take it down" },
] as const;

/** When an announcement typed now for this long comes down (London end of day), or null for never. */
export function announceUntil(forKey: unknown, now: Date): Date | null | undefined {
  const days = forKey === "today" ? 0 : forKey === "3days" ? 2 : forKey === "week" ? 6 : forKey === "removed" ? null : undefined;
  if (days === undefined) return undefined;
  if (days === null) return null;
  const end = weekFrom(now)[days];
  // 23:59 London that day: UTC midnight of the next day, less the London offset, near enough (an hour either side)
  const utc = Date.parse(`${end}T23:59:00Z`);
  const offset = new Date(utc).toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }) === "00" ? 3600e3 : 0;
  return new Date(utc - offset);
}

/** Is the screen's announcement up right now? */
export const announcementOn = (s: { announcement: string | null; announcementUntil: Date | null }, now: Date) =>
  !!s.announcement?.trim() && (!s.announcementUntil || s.announcementUntil.getTime() > now.getTime());

/** Days since a date (whole days, London), or null. */
export function daysSince(d: Date | null, now: Date): number | null {
  if (!d) return null;
  return Math.max(0, Math.round((Date.parse(`${londonDay(now)}T12:00:00Z`) - Date.parse(`${londonDay(d)}T12:00:00Z`)) / 86400e3));
}

/** A check's next due date: the latest record's, else when it was first due. */
export function checkDue(firstDue: Date, records: { doneAt: Date; nextDue: Date }[]): Date {
  const last = [...records].sort((a, b) => b.doneAt.getTime() - a.doneAt.getTime())[0];
  return last ? last.nextDue : firstDue;
}

/** Release notes a wall may show: published, for everyone or all staff (no admin or finance notes). */
export const wallNote = (n: { published: boolean; access: string }) => n.published && (n.access === "everyone" || n.access === "staff");
