// Crew app (stage 3c, 7 Dec 2026): the signed-in person's own earnings and expenses, from their crew
// bookings (booked onwards, not pencils or cancelled jobs), their own rates and the PSG rate card.
// Only ever their own figures.
import { prisma } from "@/lib/prisma";
import { cellKey, readPlan, shiftHours } from "@/lib/crewPlanCore";
import { crewPay, freelancePay } from "@/lib/crewPayRules";
import { overnightUplift, safeRules } from "@/lib/crewPay";
import { datesOf, readIds } from "@/lib/crewPickCore";
import { rateFor } from "@/lib/crewPayCardCore";
import { claimForCrew } from "@/lib/crewExpensesCore";
import { payRules } from "@/lib/crewPay";
import { earnings, monthTabs, readMonth, type EarnShift } from "@/lib/crewEarningsCore";
import { londonToday } from "@/lib/today";

const BOOKED = ["confirmed", "sheet_sent", "times_confirmed"];

/** Their booked shifts, each with what each day comes to (crew by the hour, freelancers by the day). */
export async function bookedShifts(crewId: number): Promise<EarnShift[]> {
  const [me, uplift, picks, person, card, safe] = await Promise.all([
    prisma.crew.findUnique({ where: { id: crewId }, select: { workerType: true } }),
    overnightUplift(),
    prisma.crewPlanPick.findMany({ where: { crewId, status: { in: BOOKED }, plan: { isTemplate: false, status: { not: "cancelled" } } }, select: { id: true, roleId: true, dayIds: true, status: true, plan: { select: { name: true, content: true } } } }),
    prisma.crewPersonRate.findMany({ where: { crewId }, select: { position: true, dayRate: true, halfDayRate: true, hourRate: true, notes: true } }),
    prisma.crewPayRate.findMany({ select: { position: true, dayRate: true, halfDayRate: true, hourRate: true, overtimeAfter: true, overtimeRate: true, minHours: true, notes: true } }),
    safeRules(),
  ]);
  return picks.map(k => {
    const content = readPlan(k.plan.content);
    const role = content.roles.find(r => r.id === k.roleId)?.role ?? "Crew";
    const r = rateFor(role, person, card);
    const ids = readIds(k.dayIds), amounts: Record<string, number | null> = {};
    for (const d of content.days.filter(x => ids.includes(x.id) && x.date)) {
      const cell = content.cells[cellKey(k.roleId, d.id)];
      amounts[d.date!] = !r || !cell ? null
        : me?.workerType === "crew" ? crewPay(cell, { hourRate: r.hourRate, minHours: r.minHours }, uplift, safe)?.amount ?? null
        : r.dayRate > 0 ? freelancePay(shiftHours(cell), r).amount : null;
    }
    return { pickId: k.id, job: k.plan.name, role, status: k.status, dates: datesOf(content, ids), dayRate: r ? (me?.workerType === "crew" ? r.hourRate : r.dayRate) : null, amounts };
  });
}

export async function myEarnings(crew: { id: number; workerType: string }, monthRaw: string | null, today = londonToday()) {
  const month = readMonth(monthRaw, today);
  const [shifts, claims, rules] = await Promise.all([
    bookedShifts(crew.id),
    prisma.crewExpense.findMany({ where: { crewId: crew.id }, select: { date: true, createdAt: true, amount: true, status: true } }),
    payRules(),
  ]);
  const e = earnings(shifts, claims.map(c => ({ date: c.date?.toISOString().slice(0, 10) ?? null, sentAt: c.createdAt.toISOString(), amount: c.amount, status: c.status })), month, today, rules, crew.workerType);
  return { ...e, months: monthTabs(today), type: crew.workerType };
}

/** Their expenses, newest first, and the booked shifts they can claim against. */
export async function myExpenses(crewId: number) {
  const rows = await prisma.crewExpense.findMany({ where: { crewId }, orderBy: { createdAt: "desc" }, take: 200, include: { pick: { select: { plan: { select: { name: true } } } }, offer: { select: { job: { select: { role: true } } } } } });
  const shifts = (await bookedShifts(crewId)).filter(s => s.dates.length)
    .map(s => ({ pickId: s.pickId, job: s.job, role: s.role, dates: [...s.dates].sort() }))
    .sort((a, b) => b.dates[0].localeCompare(a.dates[0]));
  return { claims: rows.map(e => ({ ...claimForCrew(e), job: e.pick?.plan.name ?? e.offer?.job.role ?? null })), shifts };
}
