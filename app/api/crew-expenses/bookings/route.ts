// A crew member's Hub bookings (?crewId=), to pick from when adding an expense for them (stage 2).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireExpenseChecker } from "@/lib/crewExpenseStaff";
import { projectNumberOf } from "@/lib/crewExpensesCore";

export async function GET(req: Request) {
  const c = await requireExpenseChecker();
  if ("error" in c) return c.error;
  const crewId = Number(new URL(req.url).searchParams.get("crewId"));
  if (!Number.isInteger(crewId)) return NextResponse.json({ error: "Choose who it's for" }, { status: 400 });
  const offers = await prisma.crewOffer.findMany({
    where: { crewId, status: "booked" }, orderBy: { job: { date: "desc" } }, take: 50,
    select: { id: true, job: { select: { role: true, date: true, flexNumber: true, hire: { select: { title: true, number: true, flexNumber: true } }, production: { select: { name: true, job: { select: { number: true } } } } } } },
  });
  return NextResponse.json(offers.map(o => ({
    id: o.id, label: `${o.job.role} · ${o.job.hire?.title ?? o.job.production?.name ?? ""} · ${o.job.date.toISOString().slice(0, 10)}`,
    project: projectNumberOf({ offer: { job: o.job }, production: o.job.production }),
  })));
}
