// Staff profiles and build staffing on the server (TWS stage rework step 2, 1 Dec 2026).
// Who may do what: PSG staff in the workshop's space see profiles and staff builds; only workshop
// managers and admins see or set rates. A profile with an email gets a basic Hub login: an invite
// as a freelancer of the workshop (the link is emailed when the Hub can send email, and always
// shown to the person who added them so they can pass it on).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePoUser, type PoUser } from "@/lib/purchaseOrders";
import { canSeeCompanyRecord } from "@/lib/spaces";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { newInviteToken, inviteExpiry, sendInviteEmail } from "@/lib/invites";
import { mailConfigured } from "@/lib/mail";
import { DEPARTMENTS, departmentFor, staffingSummary, staffingCompleteBlock, piecesOf, type Department } from "@/lib/staffing";

export type StaffUser = PoUser & { rates: boolean };

/** PSG staff who can open this workshop, and whether they may see rates. */
export async function staffForWorkshop(entityId: number): Promise<StaffUser | { error: NextResponse }> {
  const user = await requirePoUser();
  if ("error" in user) return user;
  if (!(await canSeeCompanyRecord({ id: user.userId, role: user.role }, entityId))) return { error: NextResponse.json({ error: "This space isn't yours" }, { status: 403 }) };
  return { ...user, rates: await isWorkshopManager(user.userId, user.role, entityId) };
}

export const PROFILE_INCLUDE = { availability: { orderBy: { fromDate: "asc" as const }, select: { id: true, fromDate: true, toDate: true, note: true } }, crew: { select: { worksFor: true } } };
type ProfileRow = Awaited<ReturnType<typeof prisma.staffProfile.findFirst<{ include: typeof PROFILE_INCLUDE }>>>;

/** Login state for each email: a Hub login, an invite waiting, or nothing. */
export async function loginsFor(emails: (string | null)[]) {
  const list = [...new Set(emails.filter((e): e is string => !!e).map(e => e.toLowerCase()))];
  if (!list.length) return new Map<string, { kind: "login" | "invited"; at: Date | null; userId?: number }>();
  const [users, invites] = await Promise.all([
    prisma.user.findMany({ where: { email: { in: list } }, select: { id: true, email: true, deactivatedAt: true } }),
    prisma.userInvite.findMany({ where: { email: { in: list }, usedAt: null, expiresAt: { gt: new Date() } }, select: { email: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
  ]);
  const m = new Map<string, { kind: "login" | "invited"; at: Date | null; userId?: number }>();
  for (const i of invites) if (!m.has(i.email.toLowerCase())) m.set(i.email.toLowerCase(), { kind: "invited", at: i.createdAt });
  for (const u of users) if (!u.deactivatedAt) m.set(u.email.toLowerCase(), { kind: "login", at: null, userId: u.id });
  return m;
}

/** A profile as sent to the page: rates only for managers and admins. */
export function profileOut(p: NonNullable<ProfileRow>, rates: boolean, login?: { kind: "login" | "invited"; at: Date | null } | undefined) {
  const { photoKey, photoData, dayRate, weekRate, monthRate, crew, ...rest } = p;
  return {
    ...rest,
    // TeamTrack TWS part a: linked to the crew directory, and whether they also work for PSG (nothing more)
    directory: crew ? (crew.worksFor === "tws" ? "tws" : "both") : "none",
    photoUrl: photoKey || photoData ? `/api/staff-profiles/${p.id}/photo?v=${p.updatedAt.getTime()}` : null,
    ...(rates ? { dayRate, weekRate, monthRate } : {}),
    login: p.email ? (login?.kind === "login" ? "login" : login?.kind === "invited" ? "invited" : "none") : "no_email",
  };
}

/**
 * Give a profile its basic login: an invite as a freelancer of the workshop, unless they already
 * have a login. Returns the link (to copy) and whether it was emailed.
 */
export async function inviteProfile(p: { id: number; name: string; email: string | null; entityId: number }) {
  if (!p.email) return { error: "Add their email first" };
  const email = p.email.toLowerCase();
  if (await prisma.user.count({ where: { email } })) return { error: "They already have a Hub login" };
  await prisma.userInvite.updateMany({ where: { email, usedAt: null }, data: { expiresAt: new Date() } });
  const token = newInviteToken();
  await prisma.userInvite.create({ data: { token, email, name: p.name, role: "freelancer", homeEntityId: p.entityId, expiresAt: inviteExpiry() } });
  await prisma.staffProfile.update({ where: { id: p.id }, data: { invitedAt: new Date() } });
  let emailed = false;
  if (mailConfigured()) {
    const workshop = (await prisma.entity.findUnique({ where: { id: p.entityId }, select: { name: true } }))?.name;
    try { await sendInviteEmail(p.name, email, token, { workshop }); emailed = true; } catch (e) { console.error("[staff invite] email", e instanceof Error ? e.message : e); }
  }
  return { link: `/invite/${token}`, emailed };
}

/** Days quoted for each department: the build's labour by discipline (8 hours a day). */
export async function quotedDays(jobId: number) {
  const stages = await prisma.partStage.findMany({ where: { part: { jobId } }, select: { days: true, hours: true, discipline: { select: { name: true } } } });
  const out: Partial<Record<Department, number>> = {};
  for (const s of stages) {
    const d = departmentFor(s.discipline.name);
    if (!d) continue;
    out[d] = (out[d] ?? 0) + (s.hours != null ? s.hours / 8 : s.days);
  }
  return out;
}

const BOOKING_SELECT = {
  id: true, department: true, head: true, status: true, days: true, startDate: true, endDate: true, pieces: true, notes: true, updatedAt: true,
  offeredAt: true, payBasis: true, weeks: { select: { monday: true, days: true, status: true, workedDays: true, invoiceId: true }, orderBy: { monday: "asc" as const } },
  profile: { select: { id: true, name: true, email: true, phone: true, photoKey: true, photoData: true, updatedAt: true, experience: true, primaryDiscipline: true, archived: true } },
} as const;

/** A build's Staffing: who's on it by department, quoted vs assigned days, and the pieces. */
export async function staffingFor(jobId: number) {
  const [bookings, quoted, parts] = await Promise.all([
    prisma.buildStaff.findMany({ where: { jobId }, select: BOOKING_SELECT, orderBy: [{ head: "desc" }, { createdAt: "asc" }] }),
    quotedDays(jobId),
    prisma.buildPart.findMany({ where: { jobId }, select: { id: true, label: true }, orderBy: [{ createdAt: "asc" }] }),
  ]);
  const partIds = new Set(parts.map(p => p.id));
  // TWS stage part d: each booking's TWS PO
  const pos = await prisma.purchaseOrder.findMany({ where: { buildStaffId: { in: bookings.map(b => b.id) }, status: { not: "cancelled" } }, select: { number: true, buildStaffId: true } });
  return {
    departments: DEPARTMENTS.map(d => ({ key: d.key, label: d.label, head: d.head, staff: d.staff })),
    bookings: bookings.map(b => {
      const { photoKey, photoData, ...profile } = b.profile;
      return { ...b, po: pos.find(p => p.buildStaffId === b.id)?.number ?? null, pieces: piecesOf(b.pieces).filter(id => partIds.has(id)), profile: { ...profile, photoUrl: photoKey || photoData ? `/api/staff-profiles/${profile.id}/photo?v=${profile.updatedAt.getTime()}` : null } };
    }),
    summary: staffingSummary(quoted, bookings),
    parts,
    completeBlock: staffingCompleteBlock(bookings),
  };
}

/** Why the Staffing stage can't be completed yet, or null. */
export async function staffingCompleteCheck(jobId: number) {
  return staffingCompleteBlock(await prisma.buildStaff.findMany({ where: { jobId }, select: { status: true } }));
}
