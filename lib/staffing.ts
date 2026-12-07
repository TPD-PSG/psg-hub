// Staff profiles and a build's Staffing stage (TWS stage rework step 2, 1 Dec 2026). Pure rules
// here, so the tests can load them directly.
import { workshopDays } from "./workshopDayCore.ts";

/** The departments a build is staffed by: a head and staff for each (from the workshop director). */
export const DEPARTMENTS = [
  { key: "carpentry", label: "Carpentry", head: "Head of Carpentry", staff: "Carpenters", also: ["carpentry", "carpenter", "joinery", "joiner", "cnc", "router"] },
  { key: "fabrication", label: "Fabrication", head: "Head of Fabrication", staff: "Fabricators", also: ["fabrication", "fabricator", "metalwork", "welding", "welder", "steel"] },
  { key: "scenic", label: "Scenic", head: "Head of Scenic", staff: "Scenic artists", also: ["scenic", "paint", "painting", "painter", "finishing"] },
  { key: "props", label: "Prop Making", head: "Head of Prop Making", staff: "Prop makers", also: ["prop", "props", "prop making", "prop maker", "sculpt"] },
  { key: "crew", label: "Crew", head: "Loadmaster", staff: "Crew", also: ["crew", "loading", "load", "loadmaster", "get out", "get-out", "install", "fit-up"] },
] as const;
export type Department = (typeof DEPARTMENTS)[number]["key"];
export const isDepartment = (s: unknown): s is Department => DEPARTMENTS.some(d => d.key === s);
export const departmentLabel = (s: string | null | undefined) => DEPARTMENTS.find(d => d.key === s)?.label ?? "";

export const EXPERIENCE = { apprentice: "Apprentice", junior: "Junior", experienced: "Experienced", senior: "Senior", head: "Head of department" } as const;
export const BOOKING = { contacted: "Contacted", pencil: "Pencil", booked: "Booked" } as const;
export type Booking = keyof typeof BOOKING;

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
/** Which department a workshop discipline's labour counts towards ("Carpentry", "CNC", "Scenic"…). */
export function departmentFor(disciplineName: string): Department | null {
  const n = key(disciplineName);
  for (const d of DEPARTMENTS) if (d.also.some(a => n === a || n.startsWith(`${a} `) || n.includes(` ${a}`) || n.startsWith(a))) return d.key;
  return null;
}

const words = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) && !isNaN(new Date(`${v.slice(0, 10)}T00:00:00Z`).getTime()) ? new Date(`${v.slice(0, 10)}T00:00:00Z`) : null);

/** A staff profile's fields (creating needs a name). Rates are only taken when `rates` is true. */
export function profileFields(b: Record<string, unknown>, creating: boolean, rates: boolean): { data: Record<string, unknown>; availability?: { fromDate: Date; toDate: Date; note: string | null }[] } | { error: string } {
  const d: Record<string, unknown> = {};
  if (creating || "name" in b) { const n = words(b.name, 120); if (!n) return { error: "Give their name" }; d.name = n; }
  if ("email" in b) {
    const e = words(b.email, 200)?.toLowerCase() ?? null;
    if (e && !EMAIL.test(e)) return { error: "That email doesn't look right" };
    d.email = e;
  }
  if ("phone" in b) d.phone = words(b.phone, 40);
  for (const k of ["primaryDiscipline", "secondaryDiscipline", "tertiaryDiscipline"] as const) {
    if (!(k in b)) continue;
    if (b[k] == null || b[k] === "") { d[k] = null; continue; }
    if (!isDepartment(b[k])) return { error: "Pick a discipline from the list" };
    d[k] = b[k];
  }
  if ("experience" in b) {
    if (b.experience == null || b.experience === "") d.experience = null;
    else if (typeof b.experience !== "string" || !(b.experience in EXPERIENCE)) return { error: "Pick an experience level from the list" };
    else d.experience = b.experience;
  }
  if (rates) for (const k of ["dayRate", "weekRate", "monthRate"] as const) {
    if (!(k in b)) continue;
    if (b[k] == null || b[k] === "") { d[k] = null; continue; }
    const n = Number(b[k]);
    if (!isFinite(n) || n < 0 || n > 1_000_000) return { error: "Rates are a number of pounds" };
    d[k] = Math.round(n * 100) / 100;
  }
  if ("notes" in b) d.notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 2000) : null;
  if ("archived" in b) d.archived = !!b.archived;
  let availability;
  if ("availability" in b) {
    if (!Array.isArray(b.availability) || b.availability.length > 50) return { error: "Available dates are a list" };
    availability = [];
    for (const r of b.availability as Record<string, unknown>[]) {
      const from = day(r?.from), to = day(r?.to);
      if (!from || !to) return { error: "Each available period needs a from and to date" };
      if (to < from) return { error: "An available period can't end before it starts" };
      availability.push({ fromDate: from, toDate: to, note: words(r.note, 200) });
    }
  }
  return { data: d, availability };
}

/** A booking on a build's Staffing (creating needs a person and a department). */
export function bookingFields(b: Record<string, unknown>, creating: boolean): { data: Record<string, unknown> } | { error: string } {
  const d: Record<string, unknown> = {};
  if (creating) {
    const id = Number(b.profileId);
    if (!Number.isInteger(id) || id < 1) return { error: "Pick someone" };
    d.profileId = id;
    if (!isDepartment(b.department)) return { error: "Pick a department" };
    d.department = b.department;
  }
  if ("head" in b) d.head = !!b.head;
  if (creating || "status" in b) {
    const s = b.status ?? "contacted";
    if (typeof s !== "string" || !(s in BOOKING)) return { error: "Contacted, pencil or booked" };
    d.status = s;
  }
  if ("days" in b) {
    if (b.days == null || b.days === "") d.days = null;
    else { const n = Number(b.days); if (!isFinite(n) || n < 0 || n > 1000) return { error: "Days are a number, 0 to 1000" }; d.days = Math.round(n * 2) / 2; }
  }
  for (const k of ["startDate", "endDate"] as const) if (k in b) d[k] = b[k] == null || b[k] === "" ? null : day(b[k]);
  if (d.startDate && d.endDate && (d.endDate as Date) < (d.startDate as Date)) return { error: "The end date is before the start" };
  if ("pieces" in b) {
    if (b.pieces == null) d.pieces = null;
    else if (!Array.isArray(b.pieces) || b.pieces.length > 200 || !b.pieces.every(x => Number.isInteger(x) && (x as number) > 0)) return { error: "Pieces are a list" };
    else d.pieces = b.pieces.length ? JSON.stringify([...new Set(b.pieces as number[])]) : null;
  }
  if ("notes" in b) d.notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 1000) : null;
  return { data: d };
}

export const piecesOf = (s: string | null | undefined): number[] => { try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.filter(Number.isInteger) : []; } catch { return []; } };

const ymd = (d: Date | string | null | undefined) => (d ? (typeof d === "string" ? d : d.toISOString()).slice(0, 10) : "");
/** Days on a booking with no days typed in: the workshop days between its dates (TWS stage part b: Monday to Friday, no bank holidays). */
export const bookingDays = (b: { startDate?: Date | string | null; endDate?: Date | string | null }) => (b.startDate && b.endDate ? workshopDays(ymd(b.startDate), ymd(b.endDate)).length : 0);

/** Quoted vs assigned days for each department: what's left, or how far over. */
export function staffingSummary(quoted: Partial<Record<Department, number>>, bookings: { department: string; days: number | null; startDate?: Date | string | null; endDate?: Date | string | null }[]) {
  return DEPARTMENTS.map(d => {
    const q = Math.round((quoted[d.key] ?? 0) * 10) / 10;
    const a = Math.round(bookings.filter(b => b.department === d.key).reduce((s, b) => s + (b.days ?? bookingDays(b)), 0) * 10) / 10;
    return { department: d.key, label: d.label, quoted: q, assigned: a, remaining: Math.max(0, Math.round((q - a) * 10) / 10), over: Math.max(0, Math.round((a - q) * 10) / 10) };
  });
}

/** Can the Staffing stage be marked complete? Null when it can, or why not. */
export function staffingCompleteBlock(bookings: { status: string }[]) {
  if (!bookings.length) return "Add the build's staff first";
  const left = bookings.filter(b => b.status !== "booked").length;
  return left ? `${left} ${left === 1 ? "person isn't" : "people aren't"} booked yet` : null;
}
