// Replacing TeamTrack, stage 2d (7 Dec 2026): what goes in a crew booking's info pack, worked out from
// the booking and the people on it. One pack per booking, the same for everyone on it: the job, where
// and who to ask, the schedule (each day, each role's call and finish, splits and overnight shifts),
// who's on it, hotels we've booked, and kit. Only booked people (confirmed onwards) are listed and
// sent it; it shows no rates, costs, emails or crew phone numbers (only the crew chief's and the PM's).
import { cellKey, isNight, type Cell, type PlanContent } from "./crewPlanCore.ts";

/** Who's listed in the pack and can be sent it. */
export const PACK_STATUSES = ["confirmed", "sheet_sent", "times_confirmed"];
export const inPack = (status: string) => PACK_STATUSES.includes(status);

export type PackPick = { name: string; roleId: string; dayIds: string[]; status: string; hotel: string; hotelNote: string | null };
export type PackInput = {
  name: string; number: string | null; status: string;
  company: string; companyPhone: string | null;
  where: string | null; pm: { name: string; phone: string | null } | null;
  chief: { name: string; phone: string | null } | null;
  wear: string | null; notes: string | null;
  content: PlanContent; picks: PackPick[];
};
export type PackShift = { role: string; count: number; times: string; night: boolean; notes: string | null; kit: string | null; people: string[] };
export type PackDay = { date: string | null; label: string; shifts: PackShift[] };
export type InfoPack = {
  title: string; number: string | null; dates: string; company: string; companyPhone: string | null;
  where: string | null; pm: { name: string; phone: string | null } | null; chief: { name: string; phone: string | null } | null;
  wear: string | null; notes: string | null; cancelled: boolean;
  days: PackDay[];
  crew: { name: string; role: string; days: string }[];
  hotels: { name: string; note: string | null }[];
  kit: { role: string; kit: string }[];
};

const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const longDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A shift's times as one line: "08:00–18:00", a split "08:00–12:00, then 19:00–23:00", "(overnight)" when it runs past midnight. */
export function shiftTimes(c: Pick<Cell, "call" | "end" | "split">) {
  if (!c.call) return "Times to follow";
  const part = (p: { call: string | null; end: string | null }) => `${p.call}${p.end ? `–${p.end}` : ""}`;
  const night = isNight({ call: c.call, end: c.end }) || (!!c.split && isNight(c.split));
  return `${part(c)}${c.split?.call ? `, then ${part(c.split)}` : ""}${night ? " (overnight)" : ""}`;
}

/** "Mon 11 Jan" for one day; "11 Jan 2027 to 14 Jan 2027" for several. */
export function packDates(dates: string[]) {
  const d = [...dates].sort();
  if (!d.length) return "Dates to follow";
  return d.length === 1 || d[0] === d[d.length - 1] ? longDay(d[0]) : `${longDay(d[0])} to ${longDay(d[d.length - 1])}`;
}

/** Someone's days as a short list: "Mon 11 Jan, Tue 12 Jan" (or "3 days, Mon 11 Jan to Wed 13 Jan" when long). */
function daysText(content: PlanContent, dayIds: string[]) {
  const ds = content.days.filter(d => dayIds.includes(d.id));
  const named = ds.map(d => (d.date ? dayWords(d.date) : d.label || "Day"));
  if (named.length <= 4) return named.join(", ");
  return `${named.length} days, ${named[0]} to ${named[named.length - 1]}`;
}

export function infoPack(i: PackInput): InfoPack {
  const c = i.content;
  const booked = i.picks.filter(k => inPack(k.status));
  const roleName = (id: string) => c.roles.find(r => r.id === id)?.role ?? "Crew";
  const days: PackDay[] = c.days.map(d => ({
    date: d.date, label: d.label,
    shifts: c.roles.flatMap(r => {
      const cell = c.cells[cellKey(r.id, d.id)];
      if (!cell || cell.count <= 0) return [];
      return [{
        role: r.role, count: cell.count, times: shiftTimes(cell), night: isNight({ call: cell.call, end: cell.end }) || (!!cell.split && isNight(cell.split)),
        notes: cell.notes, kit: cell.kit ?? null,
        people: booked.filter(k => k.roleId === r.id && k.dayIds.includes(d.id)).map(k => k.name).sort((a, b) => a.localeCompare(b)),
      }];
    }),
  })).filter(d => d.shifts.length);
  const order = (id: string) => { const n = c.roles.findIndex(r => r.id === id); return n < 0 ? 999 : n; };
  const crew = [...booked].sort((a, b) => order(a.roleId) - order(b.roleId) || a.name.localeCompare(b.name))
    .map(k => ({ name: k.name, role: roleName(k.roleId), days: daysText(c, k.dayIds) }));
  const hotels = booked.filter(k => k.hotel === "booked").map(k => ({ name: k.name, note: k.hotelNote })).sort((a, b) => a.name.localeCompare(b.name));
  const kit = c.roles.filter(r => r.kit && r.kit.trim() && days.some(d => d.shifts.some(s => s.role === r.role))).map(r => ({ role: r.role, kit: r.kit!.trim() }));
  const dates = days.map(d => d.date).filter((x): x is string => !!x);
  return {
    title: i.name, number: i.number, dates: packDates(dates), company: i.company, companyPhone: i.companyPhone,
    where: i.where, pm: i.pm, chief: i.chief, wear: i.wear, notes: i.notes, cancelled: i.status === "cancelled",
    days, crew, hotels, kit,
  };
}

/** The pack's file name: "Crew info pack - J-26-0012 - Show name.pdf" with no characters files can't have. */
export const packFileName = (p: Pick<InfoPack, "title" | "number">) => `Crew info pack - ${p.number ? `${p.number} - ` : ""}${p.title}.pdf`.replace(/[\\/:*?"<>|]/g, "-").slice(0, 150);
