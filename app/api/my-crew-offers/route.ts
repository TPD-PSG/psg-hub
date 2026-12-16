// Crew offers for the signed-in person (matched by their email to the crew directory).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { parseRun, runLabel, runSpan } from "@/lib/crewRun";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const crew = await prisma.crew.findMany({ where: { email: { not: null } }, select: { id: true, email: true } });
  const ids = crew.filter(c => c.email!.trim().toLowerCase() === email).map(c => c.id);
  const offers = ids.length ? await prisma.crewOffer.findMany({
    // A run of days that's already started still counts until its last day (crew booking part 3)
    where: { crewId: { in: ids }, OR: [{ job: { date: { gte: today } } }, { job: { runDays: { not: null }, date: { gte: new Date(today.getTime() - 120 * 86_400_000) } } }] },
    select: { token: true, status: true, job: { select: { role: true, date: true, runDays: true, callTime: true, hire: { select: { title: true } }, production: { select: { name: true } } } } },
    orderBy: { job: { date: "asc" } },
  }) : [];
  const todayIso = today.toISOString().slice(0, 10);
  const live = offers.filter(o => { const s = runSpan(parseRun(o.job.runDays) ?? []); return s ? s.last >= todayIso : o.job.date >= today; });
  return NextResponse.json({ isCrew: ids.length > 0, offers: live.map(o => ({ link: `/crew-offer/${o.token}`, status: o.status, role: o.job.role, date: o.job.date, when: o.job.runDays ? runLabel(parseRun(o.job.runDays) ?? []) : null, callTime: o.job.callTime, for: o.job.hire?.title ?? o.job.production?.name ?? null })) });
}
