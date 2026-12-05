// Holidays and leave on the server (resource planning, Dec 2026): the Hub's leave settings, who
// approves whose leave, each person's allowance for the year, and telling people. Rules in lib/leave.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { ukDay } from "@/lib/dateRules";
import { allowanceSummary, DEFAULT_ALLOWANCE, isoOf, leaveWhen, daysText, LEAVE_KIND, leaveYear, type LeaveKind } from "@/lib/leave";

export const YEAR_START_KEY = "leaveYearStart", DEFAULT_ALLOWANCE_KEY = "leaveDefaultAllowance";

/** The leave year's first month (1 = January) and the allowance for anyone without their own. */
export async function leaveSettings() {
  const rows = await prisma.setting.findMany({ where: { key: { in: [YEAR_START_KEY, DEFAULT_ALLOWANCE_KEY] } } });
  const get = (k: string) => rows.find(r => r.key === k)?.value;
  const m = Number(get(YEAR_START_KEY)), a = Number(get(DEFAULT_ALLOWANCE_KEY));
  return { yearStart: Number.isInteger(m) && m >= 1 && m <= 12 ? m : 1, defaultAllowance: get(DEFAULT_ALLOWANCE_KEY) != null && isFinite(a) && a >= 0 ? a : DEFAULT_ALLOWANCE };
}

/** PSG staff who can have leave: admins and members still signed in. */
export const STAFF_WHERE = { role: { in: ["admin", "member"] }, deactivatedAt: null };

/**
 * Who decides this person's leave: their named approver (if still active, and not themselves),
 * otherwise the admins (but not the person). Nobody left means it's approved as asked.
 */
export async function approversFor(userId: number): Promise<number[]> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { leaveApprover: { select: { id: true, deactivatedAt: true, role: true } } } });
  const a = u?.leaveApprover;
  if (a && a.id !== userId && !a.deactivatedAt && (a.role === "admin" || a.role === "member")) return [a.id];
  return (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null, id: { not: userId } }, select: { id: true } })).map(x => x.id);
}

/** Can this person approve or decline that person's leave? Their named approver or an admin, never their own (unless nobody else can). */
export async function canDecide(viewer: { userId: number; role: string }, ownerId: number) {
  const who = await approversFor(ownerId);
  if (viewer.userId === ownerId) return who.length === 0 && viewer.role === "admin";
  return viewer.role === "admin" || who.includes(viewer.userId);
}

/** Each person's holiday for the leave year a day falls in (today by default). */
export async function summaries(userIds: number[], day = ukDay(new Date())) {
  const { yearStart, defaultAllowance } = await leaveSettings();
  const year = leaveYear(day, yearStart);
  const [users, reqs] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, leaveAllowance: true } }),
    prisma.leaveRequest.findMany({ where: { userId: { in: userIds }, kind: "holiday", status: { in: ["approved", "pending"] }, startDate: { lte: new Date(`${year.to}T00:00:00Z`) }, endDate: { gte: new Date(`${year.from}T00:00:00Z`) } } }),
  ]);
  const out = new Map<number, ReturnType<typeof allowanceSummary> & { own: boolean }>();
  for (const u of users) {
    const mine = reqs.filter(r => r.userId === u.id).map(r => ({ ...r, startDate: isoOf(r.startDate), endDate: isoOf(r.endDate) }));
    out.set(u.id, { ...allowanceSummary(u.leaveAllowance ?? defaultAllowance, mine, year), own: u.leaveAllowance != null });
  }
  return { year, map: out };
}

/** The shows a person is on during some days (for the approver to see what their leave would clash with). */
export async function workDuring(userId: number, from: Date, to: Date) {
  const a = await prisma.staffAssignment.findMany({ where: { userId, startDate: { lte: to }, endDate: { gte: from } }, select: { startDate: true, endDate: true, activityType: true, production: { select: { name: true } } }, orderBy: { startDate: "asc" } });
  return a.map(x => ({ what: x.production.name + (x.activityType ? ` (${x.activityType})` : ""), from: isoOf(x.startDate), to: isoOf(x.endDate) }));
}

type Req = { id: number; kind: string; startDate: Date; endDate: Date; startHalf: boolean; endHalf: boolean; days: number; note: string | null; user: { id: number; name: string } };
const what = (r: Req) => `${LEAVE_KIND[r.kind as LeaveKind] ?? "Leave"}: ${leaveWhen({ startDate: isoOf(r.startDate), endDate: isoOf(r.endDate), startHalf: r.startHalf, endHalf: r.endHalf })} (${daysText(r.days)})`;

/** Ask: tell whoever decides it. */
export async function tellApprovers(r: Req) {
  await notify(await approversFor(r.user.id), { kind: "leave_request", title: `${r.user.name} asks for ${what(r).replace(/^Holiday: /, "a holiday, ")}`, body: r.note, link: "/leave?tab=approve" }).catch(() => null);
}

/** Decided (or cancelled by someone else): tell the person. */
export async function tellOwner(r: Req, status: "approved" | "declined" | "cancelled", by: string, note: string | null) {
  await notify([r.user.id], { kind: "leave_decided", title: `Your ${what(r)} is ${status} by ${by}`, body: note, link: "/leave" }).catch(() => null);
}

/** An approved holiday is cancelled by the person: tell whoever approved it. */
export async function tellCancelled(r: Req & { decidedById: number | null }) {
  if (r.decidedById && r.decidedById !== r.user.id) await notify([r.decidedById], { kind: "leave_request", title: `${r.user.name} cancelled their ${what(r)}`, link: "/leave?tab=approve" }).catch(() => null);
}
