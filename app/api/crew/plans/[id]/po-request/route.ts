// Send for PO (8 Dec 2026, Toby): before confirming freelancers, the PM ticks them on Pick people and
// sends them for a PO. Finance approves it (every PSG PO waits for Finance); the booking then shows
// "PO approved: ready to confirm" and the PM sends as confirmed. Freelancers only (crew are paid
// through self-bills, staff through payroll).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { readPlan } from "@/lib/crewPlanCore";
import { FILLS } from "@/lib/crewPickCore";
import { findPlan, peopleView } from "@/lib/crewPicks";
import { syncFreelancerPos } from "@/lib/freelancerPos";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "Only the Crew area can send for a PO" }, { status: 403 });
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (p.status === "cancelled") return NextResponse.json({ error: "This booking is cancelled" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const ids = Array.isArray(b.pickIds) ? b.pickIds.map(Number).filter(n => Number.isInteger(n)) : [];
  if (!ids.length) return NextResponse.json({ error: "Tick who to send for a PO" }, { status: 400 });
  const picks = await prisma.crewPlanPick.findMany({ where: { id: { in: ids }, planId: p.id }, select: { crewId: true, status: true, crew: { select: { name: true, workerType: true } }, user: { select: { name: true } } } });
  const skipped: string[] = [];
  const ask: number[] = [];
  for (const k of picks) {
    if (!k.crewId || k.crew?.workerType !== "freelancer" || !FILLS.includes(k.status as never)) skipped.push(k.crew?.name ?? k.user?.name ?? "Someone");
    else ask.push(k.crewId);
  }
  if (!ask.length) return NextResponse.json({ error: "Only freelancers still on the job can be sent for a PO" }, { status: 400 });
  await syncFreelancerPos(p.id, { ask: [...new Set(ask)] });
  const pos = await prisma.purchaseOrder.findMany({ where: { crewPlanId: p.id, crewId: { in: ask } }, select: { crewId: true, number: true, status: true } });
  const noRate = [...new Set(ask)].filter(c => !pos.some(x => x.crewId === c)).length;
  return NextResponse.json({ sent: pos.filter(x => x.status === "awaiting_approval").length, approved: pos.filter(x => x.status === "approved").length, noRate, skipped: [...new Set(skipped)], ...(await peopleView(p.id, readPlan(p.content))) });
}
