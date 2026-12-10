// Replacing TeamTrack, stage 2b: someone's private link to their place on a crew booking (no login).
// GET what they need to know; POST accept, or say they can't do it (the place opens again and the PM
// is told). Shows no rates or costs.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readPlan } from "@/lib/crewPlanCore";
import { FILLS, HOTEL, chiefRole, datesOf, pickMessage, readIds, type Hotel } from "@/lib/crewPickCore";
import { PICK_INCLUDE, pickLines, pickName, tellPm } from "@/lib/crewPicks";
import { syncFreelancerPosQuietly } from "@/lib/freelancerPos";
import { askShowAccess } from "@/lib/showCrew";
import { STAYS_INCLUDE, myStayViews } from "@/lib/crewStays";
import { londonToday } from "@/lib/today";

const load = (token: string) => (/^[A-Za-z0-9_-]{20,64}$/.test(token) ? prisma.crewPlanPick.findUnique({
  where: { token },
  include: { ...PICK_INCLUDE, stays: STAYS_INCLUDE, plan: { include: { venue: { select: { name: true, city: true, address: true, postcode: true } }, pm: { select: { name: true } }, entity: { select: { name: true, phone: true } } } } },
}) : null);
type Row = NonNullable<Awaited<ReturnType<typeof load>>>;

async function view(k: Row) {
  const content = readPlan(k.plan.content);
  const dayIds = readIds(k.dayIds), dates = datesOf(content, dayIds).sort();
  const today = londonToday();
  const past = !!dates.length && dates[dates.length - 1] < today;
  const chief = chiefRole(content);
  const chiefPick = chief && chief.id !== k.roleId ? await prisma.crewPlanPick.findFirst({ where: { planId: k.planId, roleId: chief.id, status: { in: FILLS.filter(s => s !== "quote") } }, include: PICK_INCLUDE }) : null;
  const v = k.plan.venue;
  return {
    name: pickName(k).split(/\s+/)[0], status: k.status, answer: k.answer, reply: k.reply, past,
    canAnswer: ["pencil", "confirmed", "sheet_sent"].includes(k.status) && !past && k.plan.status !== "cancelled",
    message: k.plan.status === "cancelled" ? "This job has been cancelled. Sorry for the change." : pickMessage(k.status, k.answer, past),
    job: {
      role: content.roles.find(r => r.id === k.roleId)?.role ?? "Crew", name: k.plan.name, days: pickLines(content, k.roleId, dayIds),
      where: v ? [v.name, v.address, v.city, v.postcode].filter(Boolean).join(", ") : k.plan.venueText,
      wear: k.plan.wear, notes: k.plan.notes, hotel: HOTEL[k.hotel as Hotel] ?? null, hotelNote: k.hotelNote, stays: myStayViews(k.stays),
      chief: chiefPick ? { name: pickName(chiefPick), phone: chiefPick.crew?.phone ?? null } : null, pm: k.plan.pm?.name ?? null,
      company: k.plan.entity?.name ?? "Production Solutions Group", phone: k.plan.entity?.phone ?? null,
    },
  };
}

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const k = await load((await params).token);
  if (!k || k.status === "quote") return NextResponse.json({ error: "This link isn't right, or the booking has been withdrawn" }, { status: 404 });
  return NextResponse.json(await view(k));
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const k = await load((await params).token);
  if (!k || k.status === "quote") return NextResponse.json({ error: "This link isn't right, or the booking has been withdrawn" }, { status: 404 });
  const v = await view(k);
  if (!v.canAnswer) return NextResponse.json({ error: v.message }, { status: 409 });
  const b = await req.json().catch(() => ({}));
  if (b.answer !== "accepted" && b.answer !== "declined") return NextResponse.json({ error: "Accept, or say you can't do it" }, { status: 400 });
  const reply = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
  if (b.answer === "accepted" && k.answer === "accepted") return NextResponse.json(v);
  await prisma.crewPlanPick.update({ where: { id: k.id }, data: { answer: b.answer, answeredAt: new Date(), reply, ...(b.answer === "declined" ? { status: "declined" } : {}) } });
  await tellPm(k.plan, k, b.answer, reply, v.job.role);
  // Phone apps stage 4: a freelancer who accepts a place on a show's booking: ask the PM about show access
  if (b.answer === "accepted") await askShowAccess(k.planId, k).catch(() => null);
  await syncFreelancerPosQuietly(k.planId); // declining cancels a freelancer's PO
  return NextResponse.json(await view((await load(k.token))!));
}
