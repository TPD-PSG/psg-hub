import { Paths, File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { api, apiBase, getToken, isOffline } from "./api";
import { enqueue } from "./outbox";

// Phone apps stage 5 (9 Dec 2026): PMs and the office, every day. What needs you, Approve, your crew
// bookings, your tasks, your week and holiday. The lists come from /api/staff-app/…; approving,
// querying and confirming use the Hub's own routes, with the same checks as the website.

export type Need = { kind: string; count: number; title: string; sub: string | null; to: string };
export type TodayCrew = { planId: number; name: string; people: number; clockedIn: number; clockedOut: number };
export type StaffTask = { id: number; title: string; description: string | null; status: string; priority: string; due: string | null; dueWords: string | null; show: string | null; needsSignoff: boolean; who: string | null };
export type StaffToday = { today: string; needs: Need[]; todayCrew: TodayCrew[]; tasksToday: StaffTask[] };

export type W = { call: string; end: string; split: { call: string; end: string } | null };
export type InvoiceItem = { id: number; party: string; reference: string | null; forWhat: string | null; gross: number; net: number; dueDate: string | null; note: string | null; file: string | null; whoApproves: string };
export type PoItem = { id: number; number: string; supplier: string; total: number; raisedBy: string | null; for: string | null; company: string | null; notes: string | null; createdAt: string; lines: { description: string; quantity: number; unitCost: number }[] };
export type CrewExpenseItem = { id: number; who: string; kind: string; description: string; amount: number; date: string | null; shift: string | null; trip: string | null; for: string | null; receipt: boolean };
export type ExpenseItem = { id: number; who: string | null; description: string; supplier: string | null; gross: number; date: string | null; for: string | null; category: string; paidBy: string | null; documents: number };
export type LeaveItem = { id: number; who: string | null; kind: string; when: string; days: number; note: string | null; left: number | null };
export type TimesItem = { planId: number; name: string; queried: { pickId: number; name: string; role: string; date: string; worked: W | null; booked: W | null; note: string | null }[]; agreed: number; toCheck: number };
// Stage 7j: recruitment jobs and offers, staffing costers sent to you, H&S sign-offs waiting on you
export type JobItem = { id: number; title: string; company: string; code: string; details: string | null; salary: string | null; hours: string | null; numberToHire: number; closingDate: string | null; budgeted: boolean | null; advert: string | null; askedBy: string | null; hiringManager: string | null; askedAt: string | null };
export type OfferItem = { id: number; applicantId: number; name: string; jobTitle: string; job: string; company: string; code: string; salary: string; hours: string | null; startDate: string | null; probation: string; askedBy: string | null; askedAt: string | null };
export type CosterItem = { id: number; name: string; show: string; productionId: number; sentBy: string | null; sentAt: string | null; total: number; days: number; people: number; from: string | null; to: string | null; departments: { name: string; days: number; total: number }[]; notes: string | null };
export type HsSignItem = { key: string; kind: "ra" | "pack" | "ms" | "cpp"; id: number; step: "countersign" | "review"; title: string; sub: string; high: boolean; hubPath: string };
export type ApproveData = {
  can: { invoices: boolean; pos: boolean; crewExpenses: boolean; expenses: boolean; leave: boolean; times: boolean; recruitment?: boolean; costers?: boolean; hs?: boolean };
  invoices: InvoiceItem[]; pos: PoItem[]; crewExpenses: CrewExpenseItem[]; expenses: ExpenseItem[]; leave: LeaveItem[]; times: TimesItem[];
  jobs?: JobItem[]; offers?: OfferItem[]; costers?: CosterItem[]; hs?: HsSignItem[];
};

export type Booking = { id: number; name: string; status: string; first: string | null; last: string | null; where: string | null; open: number; answers: number; booked: number; roles: number };
export type Bookings = { today: string; bookings: Booking[]; todayCrew: TodayCrew[]; canEdit: boolean };

export type WeekItem = { kind: "show" | "crew" | "leave" | "booking" | "task" | "bank"; label: string; sub: string | null; pending?: boolean; planId?: number; taskId?: number };
export type Week = { monday: string; today: string; days: { date: string; items: WeekItem[] }[] };

export const tw = (w: W) => `${w.call}–${w.end}${w.split ? `, then ${w.split.call}–${w.split.end}` : ""}`;

/** Approve, query, confirm or tick: sent now, or with no signal kept and sent later. */
export async function staffDo(path: string, method: "POST" | "PATCH" | "PUT", json: Record<string, unknown>, label: string): Promise<"sent" | "saved"> {
  try {
    await api(path, { method, json });
    return "sent";
  } catch (e) {
    if (!isOffline(e)) throw e;
    await enqueue({ label, method, path, json });
    return "saved";
  }
}

/** Open a file from the Hub (an invoice, a receipt), kept on the phone once opened. */
export async function openHubFile(path: string, key: string, name: string) {
  const safe = name.replace(/[^\w.-]+/g, "_").slice(-80);
  const file = new File(Paths.cache, `hub-${key}-${safe}`);
  let mime = "application/octet-stream";
  if (!file.exists) {
    const token = await getToken();
    let res: Response;
    try {
      res = await fetch(`${apiBase()}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    } catch {
      throw new Error("No signal, and this file isn't saved on the phone yet.");
    }
    if (!res.ok) throw new Error("That file isn't there.");
    mime = res.headers.get("content-type")?.split(";")[0] ?? mime;
    file.create({ overwrite: true });
    file.write(new Uint8Array(await res.arrayBuffer()));
  } else if (/\.pdf$/i.test(name)) mime = "application/pdf";
  if (!(await Sharing.isAvailableAsync())) throw new Error("This phone can't open files from the app.");
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: name, UTI: mime === "application/pdf" ? "com.adobe.pdf" : undefined });
}

// A crew booking (the Hub's /api/crew/plans/[id] and /people)
export type PlanDay = { id: string; date: string | null; label: string };
export type PlanRole = { id: string; role: string; type: string };
export type PlanView = {
  plan: {
    id: number; name: string; status: string; number: string | null; firstDay: string | null; lastDay: string | null; notes: string | null;
    venue: { name: string; city: string | null } | null; venueText: string | null; pm: { id: number; name: string | null } | null;
    content: { days: PlanDay[]; roles: PlanRole[]; cells: Record<string, { count: number; call: string | null; end: string | null }> };
  };
  canEdit: boolean;
};
export type Pick = { id: number; roleId: string; crewId: number | null; userId: number | null; name: string; type: string; phone: string | null; dayIds: string[]; status: string; toldAt: string | null; answer: string | null; answeredAt: string | null; reply: string | null };
export type People = {
  picks: Pick[]; places: { roleId: string; dayId: string; needed: number; filled: number; open: number; over: number }[];
  pos: { crewId: number; number: string; status: string; sentBack: string | null }[];
  canEdit: boolean;
};
export type Avail = { asked: string[]; free: string[] | null; answeredAt: string | null; note: string | null; sentAt: string };
export type Candidate = {
  kind: "crew" | "staff"; id: number; name: string; type: string; discipline: string | null; doesRole: boolean; expired: string[]; cantWork: string[];
  busy: { date: string; label: string }[]; picked: boolean; free: boolean; rating?: { avg: number | null; count: number } | null; skill?: { level: number; ok: boolean } | null; avail?: Avail | null;
};
export type Candidates = { role: string; days: string[]; people: Candidate[]; needs?: { skill: string; min: number } | null };

export const PICK_LABEL: Record<string, string> = { quote: "Picked, not told", pencil: "Pencil", confirmed: "Confirmed", sheet_sent: "Info pack sent", times_confirmed: "Times confirmed", declined: "Can't do it", released: "Released" };
export const PLAN_LABEL: Record<string, string> = { quote: "Quote", pencil: "Pencil", confirmed: "Confirmed", cancelled: "Cancelled" };
export const planKey = (id: number | string) => `staff-plan-${id}`;
export const peopleKey = (id: number | string) => `staff-plan-people-${id}`;
