import type { Me } from "./types";

// Phone apps stage 8 (9 Dec 2026): TWS Hub, everyone in the workshop. Clocking, scanning, operator checks,
// builds and confirming days come from /api/staff-app/tws/…; My work, a piece, inductions, incidents,
// samples, loading, staffing, offers, pay and invoices use the Hub's own routes, with the same checks.

/** The workshop space this login works in (their home company's space). */
export const spaceOf = (me: Me) => (me.homeCompany?.kind === "workshop" ? me.homeCompany.slug : null) ?? null;
export const isStaff = (me: Me) => me.role === "admin" || me.role === "member";
export const q = (slug: string | null) => (slug ? `?space=${encodeURIComponent(slug)}` : "");

export type ClockView = {
  space: { slug: string; name: string };
  me: { staff: boolean; manager: boolean; name: string };
  on: { jobId: number; build: string; since: string } | null;
  jobs: { id: number; number: string; title: string; stage: string | null }[];
  whosIn: { name: string; freelancer: boolean; build: string; since: string }[];
  week: { build: string; startAt: string; endAt: string | null }[];
};

export type PartStage = { id: number; startDate: string | null; days: number; status: string; lateUntil: string | null; userId: number | null; discipline: { name: string; color: string | null }; user: { name: string | null } | null };
export type MyPart = {
  id: number; jobId: number; label: string; userId: number | null; startDate: string | null; days: number; hours: number | null; done: boolean; pencilled: boolean;
  labourType: { name: string } | null; materials: { id: number; description: string; quantity: number | null; unit: string | null }[];
  machines: { id: number; name: string }[]; stages: PartStage[];
};
export type MyJob = {
  id: number; number: string; title: string; stage: string | null; endDate: string | null; notes: string | null; forProduction: { name: string } | null;
  drawings: { id: number; number: string | null; title: string; rev: string; status: string; url: string; fileName: string }[];
  files: { id: number; kind: string; name: string; caption: string | null; url: string }[];
  checks: { id: number; text: string; done: boolean; createdBy: { name: string | null } | null }[];
  photos: { id: number; caption: string | null; url: string }[];
};
export type MyWork = {
  me: { id: number; name: string | null };
  parts: MyPart[]; jobs: MyJob[];
  bookings: { id: number; department: string; head: boolean; status: string; startDate: string | null; endDate: string | null; job: { id: number; number: string; title: string } }[];
};

export type Induction = "valid" | "due" | "expired" | "none";
export type SafetyRow = {
  id: number; name: string; location: string | null; needsInduction: boolean; induction: Induction | null; refresherDue: string | null; trainers: string[]; outOfUse: string | null;
  check: { every: "day" | "week"; lines: string[]; state: "none" | "ok" | "due" | "failed"; last: { passed: boolean; at: string; by: string; failed: string[]; notes: string | null } | null } | null;
  canCheck: boolean;
};
export type SafetyView = { space: { slug: string }; me: { staff: boolean; manager: boolean }; inductions: SafetyRow[]; checks: SafetyRow[]; setup: { id: number; name: string; every: string | null; lines: string[] }[] };
export const INDUCTION_LABEL: Record<Induction, string> = { valid: "Inducted", due: "Refresher due", expired: "Lapsed", none: "Not inducted" };
export const inductionTone = (s: Induction | null) => (s === "valid" ? "ok" : s === "due" ? "warn" : "danger") as "ok" | "warn" | "danger";

export type BuildRow = { id: number; number: string; title: string; show: string | null; dueOut: string | null; stage: string | null; stageLabel: string; stagesDone: number; pieces: number; piecesDone: number; openIssues: number };
export type BuildsList = { space: { slug: string; name: string }; me: { staff: boolean; manager: boolean }; live: BuildRow[]; quotes: BuildRow[]; delivered: BuildRow[] };
export type BuildView = BuildRow & {
  me: { staff: boolean; manager: boolean };
  stages: { stage: string; label: string; status: "open" | "done" | "todo"; canStart: boolean; why: string | null; completeWhy: string | null; completedAt: string | null; completedBy: string | null }[];
  staffing: { id: number; name: string; department: string; head: boolean; status: string; from: string | null; to: string | null }[];
  whosIn: { name: string; since: string }[];
};

export type Scanned =
  | { kind: "part"; partId: number; jobId: number; piece: string; build: string; dueOut: string | null; itemNumber: number | null; weightKg: number | null; trailer: string | null; loadingPosition: string | null; where: string | null; packed: string | null; state: "not_packaged" | "packaged" | "loaded" }
  | { kind: "stored"; id: number; name: string; quantity: number; weightKg: number | null; where: string; build: string | null; notes: string | null };

export type ConfirmList = { me: { manager: boolean; lead: boolean }; weeks: { bookingId: number; monday: string; week: string; name: string; department: string; jobId: number; build: string; booked: number; worked: number | null; confirmedBy: string | null }[] };

export type WorkshopOffer = {
  id: number; job: { number: string; title: string; show: string | null; workshop: string; slug: string | null }; role: string; youLead: boolean;
  weeks: { monday: string; label: string; days: number; status: "offered" | "accepted" | "declined" }[];
  day: { start: string; end: string; hours: number }; reportTo: { name: string; phone: string | null; role: string } | null; notes: string | null;
  pay: { dayRate: number | null; weekRate: number | null }; team: { name: string; role: string }[];
};

export type PayBooking = {
  id: number; job: string; basis: "day" | "week"; rates: { dayRate: number | null; weekRate: number | null }; po: { number: string; total: number } | null;
  weeks: { monday: string; label: string; booked: number; worked: number | null; confirmedBy: string | null; state: "invoiced" | "confirmed" | "waiting" }[];
  ready: { weeks: number; lines: { description: string; quantity: number; unitCost: number }[]; net: number; problem: string | null };
  invoices: { id: number; reference: string | null; net: number; vat: number; sent: string; state: string }[];
};

export type TwsInvoice = {
  id: number; reference: string | null; freelancer: string; net: number; vat: number; sent: string; job: { id: number; label: string } | null;
  po: { number: string; total: number | null; invoiced: number | null } | null; days: number | null; approval: string; approvedBy: string | null; note: string | null; paid: boolean; checks: string[]; ok: boolean;
};

export type StaffingBooking = {
  id: number; department: string; head: boolean; status: string; days: number | null; startDate: string | null; endDate: string | null; offeredAt: string | null; po: string | null;
  weeks: { monday: string; days: number; status: string; workedDays: number | null }[];
  profile: { id: number; name: string; email: string | null; phone: string | null };
};
export type Staffing = { departments: { key: string; label: string }[]; bookings: StaffingBooking[]; summary: { department: string; label: string; quoted: number; assigned: number; remaining: number; over: number }[]; completeBlock: string | null };

export type CrewCell = { kind: "booked" | "pencil" | "psg" | "off" | "free"; label: string; days?: number; jobId?: number };
export type CrewGrid = { weeks: { monday: string; sunday: string }[]; rows: { id: number; name: string; department: string | null; linked: boolean; cells: CrewCell[][] }[] };

export const DEPT_LABEL: Record<string, string> = { carpentry: "Carpentry", fabrication: "Fabrication", scenic: "Scenic", props: "Props", crew: "Crew" };
export const dept = (k: string) => DEPT_LABEL[k] ?? k;

/** Which list a part sits in on My work. */
export function partWhen(p: MyPart, today: string): "today" | "week" | "later" | "done" {
  if (p.done) return "done";
  if (!p.startDate) return "later";
  const start = p.startDate.slice(0, 10);
  const end = new Date(new Date(`${start}T12:00:00Z`).getTime() + Math.max(1, p.days) * 86_400_000).toISOString().slice(0, 10);
  if (start <= today && today < end) return "today";
  if (start <= today) return "today"; // overrunning: still on it
  const week = new Date(new Date(`${today}T12:00:00Z`).getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
  return start <= week ? "week" : "later";
}

export const sinceLabel = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  const h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min` : `${m} min`;
};
