// Crewing in the Rentals & Crew space (7 Dec 2026): the crewing home on the server. To-dos from the
// crew bookings this person can see, clashes and who's working this week (from the crew grid), and
// how many sign-ups and crew expenses are waiting.
import { prisma } from "@/lib/prisma";
import { myCompanyLimit, inScope } from "@/lib/companyScope";
import { crewGrid } from "@/lib/crewGrid";
import { clashes } from "@/lib/crewGridCore";
import { FILLS } from "@/lib/crewPickCore";
import { pickName, PICK_INCLUDE } from "@/lib/crewPicks";
import { crewToDo, workingOn } from "@/lib/crewHomeCore";
import { londonToday } from "@/lib/today";

const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export async function crewHome(todayRaw?: string) {
  const today = todayRaw && /^\d{4}-\d{2}-\d{2}$/.test(todayRaw) ? todayRaw : londonToday();
  const week = Array.from({ length: 7 }, (_, i) => plus(today, i));
  const limit = await myCompanyLimit();
  const [plans, grid, signups, expenses] = await Promise.all([
    prisma.crewPlan.findMany({
      where: { isTemplate: false, status: { not: "cancelled" } },
      select: {
        id: true, name: true, status: true, content: true, entityId: true,
        production: { select: { entityId: true } }, hire: { select: { entityId: true } }, job: { select: { entityId: true } },
        picks: { where: { status: { in: FILLS } }, include: PICK_INCLUDE },
      },
      orderBy: { id: "desc" }, take: 500,
    }),
    crewGrid(today, 2),
    prisma.crewSignup.count({ where: { status: "pending", confirmedAt: { not: null } } }),
    prisma.crewExpense.count({ where: { status: "submitted" } }),
  ]);
  const seen = plans.filter(p => inScope(limit, p.entityId ?? p.hire?.entityId ?? p.job?.entityId ?? p.production?.entityId ?? null));
  const todo = crewToDo(seen.map(p => ({
    id: p.id, name: p.name, status: p.status, content: p.content,
    picks: p.picks.map(k => ({ id: k.id, name: pickName(k), roleId: k.roleId, status: k.status, dayIds: k.dayIds, toldAt: k.toldAt, answer: k.answer })),
  })), today);
  const days = grid.days.filter(d => week.includes(d));
  return {
    today, week,
    ...todo,
    clashes: clashes(grid.people, days),
    working: workingOn(grid.people, days),
    signups, expenses,
  };
}
