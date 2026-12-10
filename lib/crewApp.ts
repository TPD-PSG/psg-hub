// Crew app (Replacing TeamTrack, stage 3a, 7 Dec 2026) on the server. A crew login ("crew" type) is
// invited from a person's crew profile and linked to their crew directory record when they accept.
// It opens the crew app and nothing else (proxy.ts, lib/permissions.ts): their shifts, with Accept /
// Can't do it on anything waiting for an answer. Private links keep working for everyone else.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { mailConfigured } from "@/lib/mail";
import { CREW_PERMS } from "@/lib/permissions";
import { inviteExpiry, newInviteToken, sendInviteEmail } from "@/lib/invites";
import { readPlan } from "@/lib/crewPlanCore";
import { PICK_STATUS, chiefRole, datesOf, pickMessage, readIds, type PickStatus } from "@/lib/crewPickCore";
import { pickLines } from "@/lib/crewPicks";
import { londonToday } from "@/lib/today";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Where a person is with the app: has it, invited (link open), or not yet. */
export async function appStatus(crewId: number) {
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { email: true, userId: true, user: { select: { email: true, role: true } } } });
  if (!c) return null;
  const inv = c.email ? await prisma.userInvite.findFirst({ where: { crewId, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { createdAt: true, expiresAt: true } }) : null;
  return {
    email: c.email, hasApp: !!c.userId, loginEmail: c.user?.email ?? null, loginType: c.user?.role ?? null,
    invitedAt: inv?.createdAt.toISOString() ?? null, inviteExpires: inv?.expiresAt.toISOString() ?? null,
  };
}

/**
 * Invite someone in the crew directory to the crew app. A crew login already on their email is just
 * linked; a staff or client login on it is refused (one email, one login). Returns the link to copy.
 */
export async function inviteCrew(crewId: number) {
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true, name: true, email: true, userId: true } });
  if (!c) return { error: "Not found", status: 404 };
  if (c.userId) return { error: "They already have the crew app", status: 409 };
  const email = c.email?.trim().toLowerCase() ?? "";
  if (!EMAIL.test(email)) return { error: "Add their email first", status: 400 };
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true, crewEntry: { select: { id: true } } } });
  if (existing) {
    // A workshop freelancer's login (TWS) opens the crew app too: one person, one login
    if (existing.role !== "crew" && existing.role !== "freelancer") return { error: "That email already has a Hub login (staff or client). Crew app logins need their own email.", status: 409 };
    if (existing.crewEntry) return { error: "That crew app login belongs to someone else in the crew directory", status: 409 };
    await prisma.crew.update({ where: { id: c.id }, data: { userId: existing.id } });
    return { linked: true, link: null, emailed: false };
  }
  await prisma.userInvite.updateMany({ where: { email, usedAt: null }, data: { expiresAt: new Date() } });
  const token = newInviteToken();
  await prisma.userInvite.create({ data: { token, email, name: c.name, role: "crew", permissions: CREW_PERMS, crewId: c.id, expiresAt: inviteExpiry() } });
  let emailed = false;
  if (mailConfigured()) {
    try { await sendInviteEmail(c.name, email, token, { crew: true }); emailed = true; } catch (e) { console.error("[crew app invite] email", e instanceof Error ? e.message : e); }
  }
  return { linked: false, link: `/invite/${token}`, emailed };
}

/** The signed-in crew login and their crew directory record (crew logins only). */
export async function crewAppUser(): Promise<{ userId: number; crew: { id: number; name: string; workerType: string } } | { error: NextResponse }> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  // TWS stage part c: one login. A workshop freelancer's Hub login opens the crew app too, once linked.
  if (u.role !== "crew" && u.role !== "freelancer") return { error: NextResponse.json({ error: "The crew app is for crew logins" }, { status: 403 }) };
  let crew = await prisma.crew.findUnique({ where: { userId: Number(u.id) }, select: { id: true, name: true, workerType: true } });
  // A workshop login made after their profile was linked: connect it the first time they open the app
  if (!crew && u.role === "freelancer") {
    const me = await prisma.user.findUnique({ where: { id: Number(u.id) }, select: { email: true } });
    const prof = me?.email ? await prisma.staffProfile.findFirst({ where: { email: me.email, crewId: { not: null }, crew: { userId: null } }, select: { crewId: true } }) : null;
    if (prof?.crewId) crew = await prisma.crew.update({ where: { id: prof.crewId }, data: { userId: Number(u.id) }, select: { id: true, name: true, workerType: true } });
  }
  if (!crew) return { error: NextResponse.json({ error: "Your login isn't linked to the crew directory yet. Ask the office." }, { status: 404 }) };
  return { userId: Number(u.id), crew };
}

/** Their shifts: crew bookings they've been told about, still to come (or still on), soonest first; plus older-style crew offers. */
export async function myShifts(crewId: number, todayRaw?: string) {
  const today = todayRaw ?? londonToday();
  const picks = await prisma.crewPlanPick.findMany({
    where: { crewId, status: { notIn: ["quote", "released", "declined"] }, plan: { isTemplate: false } },
    include: { plan: { select: { id: true, name: true, status: true, content: true, wear: true, venueText: true, venue: { select: { name: true, city: true } } } } },
    orderBy: { id: "desc" }, take: 300,
  });
  const shifts = picks.flatMap(k => {
    const content = readPlan(k.plan.content);
    const ids = readIds(k.dayIds), dates = datesOf(content, ids).sort();
    const last = dates[dates.length - 1] ?? null;
    if (last && last < today) return [];
    const cancelled = k.plan.status === "cancelled";
    const chief = chiefRole(content);
    return [{
      id: k.id, token: k.token, status: k.status as PickStatus, statusLabel: PICK_STATUS[k.status as PickStatus] ?? k.status, answer: k.answer,
      job: k.plan.name, role: content.roles.find(r => r.id === k.roleId)?.role ?? "Crew", chief: chief?.id === k.roleId,
      first: dates[0] ?? null, last, days: pickLines(content, k.roleId, ids),
      where: k.plan.venue ? `${k.plan.venue.name}${k.plan.venue.city ? `, ${k.plan.venue.city}` : ""}` : k.plan.venueText,
      cancelled, canAnswer: ["pencil", "confirmed", "sheet_sent"].includes(k.status) && !cancelled && k.answer !== "accepted",
      message: cancelled ? "This job has been cancelled." : pickMessage(k.status, k.answer, false),
    }];
  }).sort((a, b) => (a.first ?? "9999").localeCompare(b.first ?? "9999") || a.id - b.id);
  const offers = await prisma.crewOffer.findMany({
    where: { crewId, job: { date: { gte: new Date(`${today}T00:00:00Z`) } } },
    select: { token: true, status: true, job: { select: { role: true, date: true, callTime: true, hire: { select: { title: true } }, production: { select: { name: true } } } } },
    orderBy: { job: { date: "asc" } }, take: 100,
  });
  return {
    shifts,
    offers: offers.map(o => ({ link: `/crew-offer/${o.token}`, status: o.status, role: o.job.role, date: o.job.date.toISOString().slice(0, 10), callTime: o.job.callTime, for: o.job.hire?.title ?? o.job.production?.name ?? null })),
  };
}
