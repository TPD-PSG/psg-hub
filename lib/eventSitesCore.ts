// Events stage 3.6 (19 Dec 2026, mock-up "Dates and sites"): a roadshow or series, date by date and site by site,
// like tour stops on a production. Pure rules, shared with the tests.
import { cleanPostcode } from "./geoCore.ts";

export const SITE_STATUS = {
  pencilled: { label: "Pencilled", tone: "plain" }, confirmed: { label: "Confirmed", tone: "good" }, cancelled: { label: "Cancelled", tone: "plain" },
} as const;
export type SiteStatus = keyof typeof SITE_STATUS;
export type Tone = "good" | "warn" | "bad" | "plain";
const LICENCE_OK = new Set(["granted", "done", "booked"]);

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export type SiteIn = { day?: string; site?: string; postcode?: string | null; status?: SiteStatus; crewNeeded?: number | null; notes?: string | null };
export function readSite(b: Record<string, unknown>, creating: boolean): { error: string } | SiteIn {
  const out: SiteIn = {};
  if (creating || b.day !== undefined) {
    if (typeof b.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.day) || isNaN(Date.parse(`${b.day}T12:00:00Z`))) return { error: "Pick the date" };
    out.day = b.day;
  }
  if (creating || b.site !== undefined) { const s = txt(b.site, 120); if (!s) return { error: "Say where the site is" }; out.site = s; }
  if (b.postcode !== undefined) {
    const raw = txt(b.postcode, 12);
    if (raw && !cleanPostcode(raw)) return { error: "That doesn't look like a UK postcode" };
    out.postcode = raw ? cleanPostcode(raw) : null;
  }
  if (b.status !== undefined) { if (typeof b.status !== "string" || !(b.status in SITE_STATUS)) return { error: "Unknown status" }; out.status = b.status as SiteStatus; }
  if (b.crewNeeded !== undefined) {
    if (b.crewNeeded === null || b.crewNeeded === "") out.crewNeeded = null;
    else { const n = Number(b.crewNeeded); if (!Number.isInteger(n) || n < 0 || n > 500) return { error: "Crew needed is a whole number up to 500" }; out.crewNeeded = n; }
  }
  if (b.notes !== undefined) out.notes = txt(b.notes, 1000) || null;
  return out;
}

/** The Status column: cancelled, then a licence still to come, then pencilled or confirmed. */
export function siteCheck(status: string, licences: { status: string }[]): { label: string; tone: Tone } {
  if (status === "cancelled") return { label: "Cancelled", tone: "plain" };
  if (licences.some(l => l.status === "refused")) return { label: "Licence refused", tone: "bad" };
  if (licences.some(l => !LICENCE_OK.has(l.status))) return { label: "Licence due", tone: "warn" };
  return { ...(SITE_STATUS[status as SiteStatus] ?? SITE_STATUS.pencilled) };
}

/** "12" or "10 of 12" crew booked for the day. */
export const crewLabel = (booked: number, needed: number | null) => (needed ? `${booked} of ${needed}` : String(booked));

/** The header line, like the mock-up's "4 dates · Jul 2027". */
export function sitesLine(sites: { day: string; status: string }[]): string | null {
  const live = sites.filter(s => s.status !== "cancelled").map(s => s.day).sort();
  if (!live.length) return null;
  const m = (d: string, year: boolean) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
  const a = live[0], b = live[live.length - 1];
  const span = a.slice(0, 7) === b.slice(0, 7) ? m(a, true) : a.slice(0, 4) === b.slice(0, 4) ? `${m(a, false)}–${m(b, true)}` : `${m(a, true)} – ${m(b, true)}`;
  return `${live.length} date${live.length === 1 ? "" : "s"} · ${span}`;
}

/** A roadshow's days for run sheets and phones: one per date that's not cancelled, named by its site. */
export const siteDays = (sites: { day: string; site: string; status: string }[]) =>
  sites.filter(s => s.status !== "cancelled").sort((a, b) => a.day.localeCompare(b.day)).map(s => ({ day: s.day, phase: s.site }));
