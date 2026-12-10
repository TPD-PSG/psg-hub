// Replacing TeamTrack, stage 2b: send a crew booking to the people picked, as a pencil (hold the dates)
// or confirmed. Each gets an email with their private link (and a notification on their Hub login);
// every message goes in the sent log. The proxy lets only the Crew area send.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { readPlan } from "@/lib/crewPlanCore";
import { canSend, readIds } from "@/lib/crewPickCore";
import { PICK_INCLUDE, findPlan, peopleView, tellPick } from "@/lib/crewPicks";
import { syncFreelancerPosQuietly } from "@/lib/freelancerPos";
import { belowLevel } from "@/lib/skills";
import { ticketGap } from "@/lib/hsTraining";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (b.as !== "pencil" && b.as !== "confirmed") return NextResponse.json({ error: "Send as a pencil or confirmed" }, { status: 400 });
  const as = b.as;
  const ids = Array.isArray(b.pickIds) ? b.pickIds.map(Number).filter(n => Number.isInteger(n)) : [];
  if (!ids.length) return NextResponse.json({ error: "Tick who to send to" }, { status: 400 });
  if (p.status === "cancelled") return NextResponse.json({ error: "This booking is cancelled" }, { status: 409 });
  const picks = await prisma.crewPlanPick.findMany({ where: { id: { in: ids }, planId: p.id }, include: PICK_INCLUDE });
  const skipped: string[] = [], belowLevelNames: string[] = [], noTicket: string[] = [];
  const sent: { id: number; channel: string }[] = [];
  const content = readPlan(p.content);
  for (const k of picks) {
    if (!canSend(k.status, as)) { skipped.push(k.crew?.name ?? k.user?.name ?? "Someone"); continue; }
    // Skill ratings part B: rated below the role's level since being picked (and not booked anyway by a named person)
    const role = content.roles.find(r => r.id === k.roleId);
    if (k.crewId && role?.skillId && await belowLevel(k.crewId, role)) {
      const overridden = await prisma.crewSafetyOverride.findFirst({ where: { planId: p.id, crewId: k.crewId, role: role.role, warnings: { contains: "Skill: " } }, select: { id: true } });
      if (!overridden) { belowLevelNames.push(k.crew?.name ?? "Someone"); continue; }
    }
    // Group H&S stage 4: a needed ticket missing, or run out before the last day booked, since being picked
    if (role?.skillId) {
      const ids = readIds(k.dayIds);
      const dates = content.days.filter(d => ids.includes(d.id) && d.date).map(d => d.date as string);
      if (await ticketGap(k.crewId ? { crewId: k.crewId } : { userId: k.userId ?? undefined }, role, dates)) { noTicket.push(k.crew?.name ?? k.user?.name ?? "Someone"); continue; }
    }
    const fresh = await prisma.crewPlanPick.update({ where: { id: k.id }, data: { status: as, toldAt: new Date(), ...(k.status !== as ? { answer: null, answeredAt: null } : {}) }, include: PICK_INCLUDE });
    sent.push({ id: k.id, channel: await tellPick(as, fresh, p, u.userId || null) });
  }
  await syncFreelancerPosQuietly(p.id); // confirmed freelancers get their PO (stage 4b part 4)
  return NextResponse.json({ sent, skipped, belowLevel: belowLevelNames, noTicket, ...(await peopleView(p.id, content)) });
}
