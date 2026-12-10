// Crew quotes on the phone (stage 7e): a crew-only job (a hire of kind "crew"), day by day like Flex and
// the website (components/rentals/CrewDays). Each day's crew lines are charges with a role, people, the
// day, start and finish, by the day or the hour, and what they're doing. Mirrors lib/crewLines.ts.
import type { Quote } from "./quotes";

export const CREW_ACTIVITIES = ["Travel", "Load in", "Rehearsal", "Previews", "Performance", "Load out"] as const;
/** PSG's mileage rate: 55p a mile (lib/hireCosts MILE_RATE) */
export const MILE_RATE = 0.55;

export type CrewRate = { id: number; role: string; workerType: string; unit: string; hours: number | null; payRate: number | null; chargeRate: number | null; archived?: boolean };
export type CrewCharge = {
  id: number; description: string; quantity: number; unitPrice: number; unitCost: number | null; crewJobId: number | null; costId: number | null; sectionId: number | null;
  crewRole: string | null; crewPeople: number | null; crewDays: number | null; crewDate: string | null; crewStart: string | null; crewEnd: string | null;
  crewUnit: string | null; crewDayUnits: number | null; crewActivity: string | null;
};
export type CrewQuote = Omit<Quote, "charges"> & { charges: CrewCharge[]; deliveryTo: string | null };
export type Cost = { id: number; kind: string; what: string | null; who: string | null; date: string | null; quantity: number; unitCost: number; unitPrice: number | null };

/** One crew line as the phone edits it. price/pay are a day's (by the day) or an hour's (by the hour). */
export type CrewLine = { role: string; people: number; date: string; start: string; end: string; unit: "day" | "hour"; price: string; pay: string; units: string; activity: string };
/** A charge that isn't crew (kept as it is) */
export type OtherCharge = { description: string; quantity: number; unitPrice: number; unitCost: number | null };

const r2 = (n: number) => Math.round(n * 100) / 100;
const str = (n: number | null | undefined) => (n == null ? "" : String(n));

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const readTime = (v: string) => { const t = v.trim().replace(/^(\d):/, "0$1:"); return TIME.test(t) ? t : null; };
/** Hours from start to finish; a finish at or before the start runs past midnight */
export function hoursBetween(start: string, end: string): number | null {
  const a = readTime(start), b = readTime(end);
  if (!a || !b) return null;
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  let d = m(b) - m(a);
  if (d <= 0) d += 24 * 60;
  return r2(d / 60);
}
/** Days charged for a day of these hours: up to 5 hours ½, up to 10 hours 1, up to 15 hours 1½… */
export const dayUnitsFor = (h: number | null) => (!h || h <= 0 ? 1 : Math.max(0.5, Math.ceil(h / 5 - 1e-9) / 2));

/** A saved crew charge as a line (an hourly line's price and pay are its day's ÷ its hours) */
export function lineFrom(c: CrewCharge, firstDay: string): CrewLine {
  const start = c.crewStart ?? "", end = c.crewEnd ?? "", h = hoursBetween(start, end), hourly = c.crewUnit === "hour" && !!h;
  return {
    role: c.crewRole ?? "", people: c.crewPeople ?? 1, date: c.crewDate?.slice(0, 10) ?? firstDay, start, end, unit: hourly ? "hour" : "day",
    price: str(hourly ? r2(c.unitPrice / h!) : c.unitPrice), pay: c.unitCost == null ? "" : str(hourly ? r2(c.unitCost / h!) : c.unitCost),
    units: str(c.crewDayUnits ?? 1), activity: c.crewActivity ?? "",
  };
}

/** A line's charge for one person for its day, and its total */
export function lineMoney(l: CrewLine) {
  const h = hoursBetween(l.start, l.end);
  const each = l.unit === "hour" ? (h ? r2((Number(l.price) || 0) * h) : 0) : r2(Number(l.price) || 0);
  const qty = l.unit === "hour" ? l.people : r2(l.people * (Number(l.units) || 1));
  return { each, qty, total: r2(each * qty), hours: h };
}

/** What the Hub is sent for a line (one day each: the job is day by day) */
export function lineOut(l: CrewLine) {
  const h = hoursBetween(l.start, l.end), hourly = l.unit === "hour" && !!h;
  const perDay = (v: string) => (v.trim() === "" ? null : hourly ? r2(Number(v) * h!) : r2(Number(v)));
  return {
    crewRole: l.role.trim(), crewPeople: l.people, crewDays: 1, crewDate: l.date, crewStart: readTime(l.start), crewEnd: readTime(l.end),
    crewUnit: hourly ? "hour" : null, crewDayUnits: hourly ? null : Number(l.units) || 1, crewActivity: l.activity.trim() || null,
    unitPrice: perDay(l.price) ?? 0, unitCost: perDay(l.pay),
  };
}

/** Picking a role on the rate card fills its charge and pay (an hourly rate stays by the hour) */
export function withRate(l: CrewLine, rates: CrewRate[]): CrewLine {
  const r = rates.find((x) => !x.archived && x.role.toLowerCase() === l.role.trim().toLowerCase());
  if (!r) return l;
  if (r.unit === "hour") return { ...l, role: r.role, unit: "hour", price: str(r.chargeRate), pay: str(r.payRate) };
  return { ...l, role: r.role, unit: "day", price: str(r.chargeRate), pay: str(r.payRate) };
}

/** A blank line on a day, with that day's times and what they're doing */
export const blankLine = (date: string, from?: CrewLine): CrewLine => ({
  role: "", people: 1, date, start: from?.start ?? "", end: from?.end ?? "", unit: "day", price: "", pay: "",
  units: String(dayUnitsFor(hoursBetween(from?.start ?? "", from?.end ?? ""))), activity: from?.activity ?? "",
});

/** The job runs from its first crew day to its last */
export function spanOf(lines: CrewLine[], fallback: string) {
  const days = [...new Set(lines.map((l) => l.date))].sort();
  return { outDate: days[0] ?? fallback, returnDate: days.at(-1) ?? fallback };
}

export const addDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** "Sat 12th December", as the quote's PDF heads each day */
export function dayHeading(d: string) {
  const t = new Date(`${d}T00:00:00Z`), n = t.getUTCDate();
  const suf = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${t.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })} ${n}${suf} ${t.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })}`;
}

/** A venue as the quote's "Venue / site": its name, then its address a part to a line (as the website) */
export type VenueAddr = { name: string; city: string | null; address: string | null; postcode: string | null; country?: string | null; dropOff?: { loadingAddress: string | null; loadingPostcode: string | null } | null };
export function venueText(v: VenueAddr) {
  const parts = (t: string | null | undefined) => (t ?? "").split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
  const own = parts(v.address).length > 0;
  const lines = own ? parts(v.address) : parts(v.dropOff?.loadingAddress);
  const has = (x: string) => lines.some((l) => l.toLowerCase().includes(x.toLowerCase()));
  for (const x of [v.city, own ? v.postcode : v.dropOff?.loadingPostcode ?? v.postcode]) if (x && x.trim() && !has(x.trim())) lines.push(x.trim());
  if (v.country && v.country !== "GB") lines.push(v.country);
  return [v.name, ...lines.filter((l) => l.toLowerCase() !== v.name.toLowerCase())].join("\n");
}
