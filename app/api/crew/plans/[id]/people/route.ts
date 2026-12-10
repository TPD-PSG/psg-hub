// Replacing TeamTrack, stage 2b: the people on a crew booking. GET the picks, open places, the crew
// chief and the sent log; POST picks someone for a role (warns first if they can't work or are busy
// elsewhere: send confirmClash to pick anyway). The proxy lets only the Crew area write here.
// Stage 5b: the warning also covers safe working across all their bookings (long days, short rest,
// the 48-hour average for crew); picking anyway past those is logged with the reason given.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { readPlan } from "@/lib/crewPlanCore";
import { FILLS, cleanDays, hotelDefault } from "@/lib/crewPickCore";
import { findPlan, newPickToken, peopleView, pickWarning } from "@/lib/crewPicks";
import { syncFreelancerPosQuietly } from "@/lib/freelancerPos";
import { logOverride, overridesFor, safetyWarnings } from "@/lib/safeWorking";
import { readOverrideReason } from "@/lib/safeWorkingCore";
import { belowLevel, mayOverride, skillOverriders } from "@/lib/skills";
import { ticketGap } from "@/lib/hsTraining";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ...(await peopleView(p.id, readPlan(p.content))), overrides: await overridesFor(p.id), canEdit: u.canEdit });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const content = readPlan(p.content);
  const role = content.roles.find(r => r.id === b.roleId);
  if (!role) return NextResponse.json({ error: "Pick a role on the plan (save the plan first if it's new)" }, { status: 400 });
  const crewId = Number(b.crewId), userId = Number(b.userId);
  let who: { crewId?: number; userId?: number }, type: string;
  if (Number.isInteger(crewId) && crewId > 0) {
    const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { workerType: true } });
    if (!c) return NextResponse.json({ error: "That person isn't in the crew directory" }, { status: 400 });
    who = { crewId }; type = c.workerType === "crew" ? "crew" : "freelancer";
  } else if (Number.isInteger(userId) && userId > 0) {
    const s = await prisma.user.findFirst({ where: { id: userId, role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true } });
    if (!s) return NextResponse.json({ error: "Only PSG staff can be picked from the staff list" }, { status: 400 });
    who = { userId }; type = "staff";
  } else return NextResponse.json({ error: "Pick someone" }, { status: 400 });
  const days = cleanDays(content, role.id, b.dayIds);
  if ("error" in days) return NextResponse.json({ error: days.error }, { status: 400 });
  const already = await prisma.crewPlanPick.findFirst({ where: { planId: p.id, roleId: role.id, ...who, status: { in: FILLS } }, select: { id: true } });
  if (already) return NextResponse.json({ error: "They're already picked for this role" }, { status: 409 });
  // Group H&S stage 4: tickets the role's skill needs (Health & safety › Training and tickets), in date
  // up to the last day booked. Missing or run out blocks the pick: there's no booking them anyway.
  const dates = content.days.filter(d => days.data.includes(d.id) && d.date).map(d => d.date as string);
  const tGap = await ticketGap(who, role, dates);
  if (tGap) return NextResponse.json({ ticketBlock: true, missing: tGap.missing, error: `${tGap.line}, so they can't be booked on it. Add the ticket to their record first.` }, { status: 403 });
  // Skill ratings part B: a role needing a skill takes people rated that level or above. Below it is
  // blocked; only the people an admin has named can book them anyway, with a reason (logged).
  const gap = who.crewId ? await belowLevel(who.crewId, role) : null;
  if (gap) {
    const can = await mayOverride(u.userId);
    const reason = readOverrideReason(b.reason);
    if (!can || b.overrideSkill !== true || !reason) {
      const names = can ? [] : (await prisma.user.findMany({ where: { id: { in: await skillOverriders() }, deactivatedAt: null }, select: { name: true, email: true } })).map(x => x.name || x.email);
      return NextResponse.json({
        skillBlock: true, canOverride: can, gap,
        error: can ? `${gap.line}. To book them anyway, give a reason.` : `${gap.line}, so they can't be booked on it.${names.length ? ` Only ${names.join(", ")} can book them anyway.` : " Nobody is named to book below a shift's level yet (Crew › Skills list)."}`,
      }, { status: can ? 409 : 403 });
    }
  }
  const safety = await safetyWarnings(who, type === "crew", content, role.id, days.data, p.id);
  if (b.confirmClash !== true) {
    const warn = await pickWarning(who, content, days.data, p.id);
    if (warn || safety.length) {
      const lines = [...(warn ? [`They ${warn.join("; ")}`] : []), ...(safety.length ? [`Safe working: ${safety.join("; ")}`] : [])];
      return NextResponse.json({ clash: true, clashes: warn ?? [], safety, error: `${lines.join("; ")}. Pick anyway?` }, { status: 409 });
    }
  }
  if (safety.length) await logOverride(p.id, who, role.role, safety, readOverrideReason(b.reason), u.userId || null);
  if (gap) await logOverride(p.id, who, role.role, [`Skill: ${gap.line}`], readOverrideReason(b.reason), u.userId || null);
  const made = await prisma.crewPlanPick.create({
    data: { planId: p.id, roleId: role.id, ...who, dayIds: JSON.stringify(days.data), status: "quote", hotel: hotelDefault(type), token: newPickToken(), createdById: u.userId || null },
  });
  await syncFreelancerPosQuietly(p.id);
  return NextResponse.json({ id: made.id, ...(await peopleView(p.id, content)), overrides: await overridesFor(p.id) }, { status: 201 });
}
