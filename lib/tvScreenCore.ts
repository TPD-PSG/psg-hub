// TV screens (14 Dec 2026): the rules, with no database, so the tests and the TV page share them.

export const PLACES = [
  { key: "office", label: "PSG office" },
  { key: "stoke", label: "The Workshop Stoke" },
  { key: "yard", label: "The yard" },
  { key: "unit2", label: "Unit 2" },
] as const;
export type PlaceKey = (typeof PLACES)[number]["key"];
export const isPlace = (v: unknown): v is PlaceKey => PLACES.some(p => p.key === v);
export const placeLabel = (k: string) => PLACES.find(p => p.key === k)?.label ?? k;

/** Every page a screen can show. `ready: false` ones are listed in Admin but come in a later stage. */
export const TV_PAGES = [
  { key: "welcome", label: "Welcome", note: "Company logo, the date and a big clock", ready: true },
  { key: "today", label: "Today & this week", note: "Shows, key dates, get-ins and get-outs", ready: false },
  { key: "crew", label: "Crew & staff out", note: "Who's on which job today, who's on leave", ready: false },
  { key: "builds", label: "TWS builds", note: "Builds by stage, due dates, late ones in red", ready: false },
  { key: "yard", label: "Yard & storage", note: "Vans and deliveries, storage bookings in and out", ready: false },
  { key: "hs", label: "H&S notices", note: "Open incidents and actions, checks due", ready: false },
  { key: "announcements", label: "Announcements", note: "A message typed for this screen", ready: false },
  { key: "whatsnew", label: "What's new", note: "The latest Hub release notes", ready: false },
  { key: "needs", label: "Needs you", note: "Team-wide items only, never anyone's own", ready: false },
  { key: "money", label: "Money", note: "PSG office screen only, if ticked", ready: false, officeOnly: true },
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

/** The page keys in a JSON list, known ones only, no repeats; money only on the office screen if ticked. */
export function pageList(json: string | null | undefined, place?: string, showMoney?: boolean): TvPageKey[] {
  let v: unknown;
  try { v = JSON.parse(json ?? "[]"); } catch { v = []; }
  const keys = Array.isArray(v) ? [...new Set(v.filter(isTvPage))] : [];
  return keys.filter(k => k !== "money" || (place === "office" && showMoney === true));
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
  return place === "office" && showMoney;
}
