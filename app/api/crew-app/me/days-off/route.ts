// Crew app (stage 3d, 7 Dec 2026): days they can't work. GET what's still to come; POST a block
// {startDate, endDate, reason} (if they're booked or pencilled on any of those days they're told, and
// so is each booking's PM); DELETE ?id= one they added.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readUnavailable } from "@/lib/crewCore";
import { crewAppUser } from "@/lib/crewApp";
import { bookedBetween, myDaysOff, tellPmsOfDaysOff } from "@/lib/crewAppMe";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";
const MAX_BLOCKS = 100;

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json(await myDaysOff(u.crew.id, u.userId));
}

export async function POST(req: NextRequest) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const b = readUnavailable(await req.json().catch(() => ({})));
  if ("error" in b) return NextResponse.json({ error: b.error.replace("they can't", "you can't") }, { status: 400 });
  if (b.endDate < londonToday()) return NextResponse.json({ error: "Those days have been and gone" }, { status: 400 });
  if ((await prisma.crewUnavailable.count({ where: { crewId: u.crew.id } })) >= MAX_BLOCKS) return NextResponse.json({ error: "That's a lot of days off: ask the office to tidy them up" }, { status: 409 });
  await prisma.crewUnavailable.create({ data: { crewId: u.crew.id, startDate: new Date(`${b.startDate}T00:00:00Z`), endDate: new Date(`${b.endDate}T00:00:00Z`), reason: b.reason, addedById: u.userId } });
  const clashes = await bookedBetween(u.crew.id, b.startDate, b.endDate);
  await tellPmsOfDaysOff(u.crew.name, clashes, b.reason);
  return NextResponse.json({ ...(await myDaysOff(u.crew.id, u.userId)), clashes: clashes.map(c => ({ job: c.k.plan.name, pickId: c.k.id, days: c.days })) }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const id = Number(req.nextUrl.searchParams.get("id"));
  const r = Number.isInteger(id) ? await prisma.crewUnavailable.findFirst({ where: { id, crewId: u.crew.id } }) : null;
  if (!r) return NextResponse.json({ error: "Those days aren't on your list" }, { status: 404 });
  if (r.addedById !== u.userId) return NextResponse.json({ error: "The office added those: ask them to change it" }, { status: 403 });
  await prisma.crewUnavailable.delete({ where: { id: r.id } });
  return NextResponse.json(await myDaysOff(u.crew.id, u.userId));
}
