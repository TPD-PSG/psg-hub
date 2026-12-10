// Phone apps stage 3 (9 Dec 2026): "Are you free?" in the app. The signed-in crew login's own
// availability questions from crew bookings that still have days to come, newest first, each with its
// private link token: the app answers through /api/crew-availability/[token], like the emailed link.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewAppUser } from "@/lib/crewApp";
import { readPlan } from "@/lib/crewPlanCore";
import { readDayIds } from "@/lib/crewAvailCore";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const today = londonToday();
  const asks = await prisma.crewAvailAsk.findMany({
    where: { crewId: u.crew.id, plan: { isTemplate: false, status: { not: "cancelled" } } },
    select: { token: true, roleId: true, dayIds: true, answeredAt: true, sentAt: true, plan: { select: { name: true, content: true, venueText: true, venue: { select: { name: true, city: true } } } } },
    orderBy: { sentAt: "desc" }, take: 100,
  });
  const out = asks.flatMap(a => {
    const content = readPlan(a.plan.content);
    const ids = readDayIds(a.dayIds);
    const dates = content.days.filter(d => ids.includes(d.id) && d.date).map(d => d.date!).sort();
    if (!dates.length || dates[dates.length - 1] < today) return [];
    const v = a.plan.venue;
    return [{
      token: a.token, job: a.plan.name, role: content.roles.find(r => r.id === a.roleId)?.role ?? "Crew",
      where: v ? `${v.name}${v.city ? `, ${v.city}` : ""}` : a.plan.venueText,
      first: dates[0], last: dates[dates.length - 1], days: dates.length, answered: !!a.answeredAt, sentAt: a.sentAt.toISOString(),
    }];
  });
  return NextResponse.json({ asks: out });
}
