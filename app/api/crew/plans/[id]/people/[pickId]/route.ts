// Replacing TeamTrack, stage 2b: one person on a crew booking. PUT their status, days or hotel; letting
// them go (released) tells them if they'd been told. DELETE takes off someone never told (anyone told
// is released instead, so the sent log stays true). The proxy lets only the Crew area write here.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { readPlan } from "@/lib/crewPlanCore";
import { cleanDays, isHotel, isPickStatus, SETTABLE } from "@/lib/crewPickCore";
import { findPlan, loadPick, peopleView, tellPick } from "@/lib/crewPicks";
import { syncFreelancerPosQuietly } from "@/lib/freelancerPos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; pickId: string }> };

async function load(ctx: Ctx) {
  const p = await findPlan(ctx);
  const k = p ? await loadPick(Number((await ctx.params).pickId) || 0) : null;
  return p && k && k.planId === p.id ? { p, k } : null;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const f = await load(ctx);
  if (!f) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { p, k } = f;
  const content = readPlan(p.content);
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  if ("status" in b) {
    if (!isPickStatus(b.status) || !SETTABLE.includes(b.status)) return NextResponse.json({ error: "Pick a status" }, { status: 400 });
    data.status = b.status;
    if (b.status === "declined" && k.answer !== "declined") Object.assign(data, { answer: "declined", answeredAt: new Date() });
  }
  if ("dayIds" in b) {
    const d = cleanDays(content, k.roleId, b.dayIds);
    if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
    data.dayIds = JSON.stringify(d.data);
  }
  if ("hotel" in b) {
    if (!isHotel(b.hotel)) return NextResponse.json({ error: "Pick the hotel: booked, none or own arrangements" }, { status: 400 });
    data.hotel = b.hotel;
  }
  if ("hotelNote" in b) data.hotelNote = typeof b.hotelNote === "string" && b.hotelNote.trim() ? b.hotelNote.trim().slice(0, 300) : null;
  await prisma.crewPlanPick.update({ where: { id: k.id }, data });
  const after = (await loadPick(k.id))!;
  const toldBefore = !!k.toldAt && k.status !== "released" && k.status !== "declined";
  if (toldBefore && data.status === "released") await tellPick("released", after, p, u.userId || null);
  else if (toldBefore && b.tell === true && (data.dayIds && data.dayIds !== k.dayIds || data.hotel && data.hotel !== k.hotel)) await tellPick("changed", after, p, u.userId || null);
  await syncFreelancerPosQuietly(p.id); // freelancer POs follow their days (stage 4b part 4)
  return NextResponse.json(await peopleView(p.id, content));
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const f = await load(ctx);
  if (!f) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (f.k.toldAt) return NextResponse.json({ error: "They've been told: release them instead, so they hear about it" }, { status: 409 });
  await prisma.crewPlanPick.delete({ where: { id: f.k.id } });
  await syncFreelancerPosQuietly(f.p.id);
  return NextResponse.json(await peopleView(f.p.id, readPlan(f.p.content)));
}
