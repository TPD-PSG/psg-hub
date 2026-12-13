// Finance › Projections (13 Dec 2026): the Monday warning (from the daily job). For each company, the main
// version of the year we're in; the check is lib/projectionsAlertsCore.ts. Sent to everyone who can open
// Projections, as the "projections_alert" notification (in the Hub and by email, as they choose).
import { prisma } from "@/lib/prisma";
import { deliver } from "@/lib/notifyPrefs";
import { projectionsLevel } from "@/lib/permissions";
import { londonToday } from "@/lib/today";
import { actualsFor } from "@/lib/projectionsActuals";
import { MAIN_SELECT, pickMain, projectionCompanies } from "@/lib/projectionsData";
import { gridOf, loadVersion } from "@/lib/projectionsVersion";
import { alertItems, type AlertInput } from "@/lib/projectionsAlertsCore";

/** Everything to warn about today (nothing is sent). */
export async function alertsNow(now = new Date()) {
  const today = londonToday(now);
  const t = new Date(`${today}T00:00:00Z`);
  const inputs: AlertInput[] = [];
  for (const c of await projectionCompanies()) {
    // the year we're in: its year end is today or later, and less than a year away
    const p = await prisma.projection.findFirst({
      where: { entityId: c.id, yearEnd: { gte: t, lt: new Date(Date.UTC(t.getUTCFullYear() + 1, t.getUTCMonth(), t.getUTCDate())) } },
      orderBy: { yearEnd: "asc" }, select: { id: true, alertDrift: true, ...MAIN_SELECT },
    });
    const top = p ? pickMain(p) : undefined;
    const v = top ? await loadVersion(top.id) : null;
    if (!p || !top || !v) continue;
    const grid = gridOf(v);
    const a = await actualsFor(v, grid, today);
    const fromWeek = Math.max(0, grid.dates.findIndex(d => d > today) - 1);
    inputs.push({
      company: c.label, label: top.label, versionId: top.id, warnBelow: v.warnBelow, drift: p.alertDrift,
      dates: grid.dates, closing: a.cash ? a.cash.closing : grid.closing, fromWeek: a.cash ? a.cash.week : fromWeek, fromBank: !!a.cash,
      actual: a.weeks ? { weeks: a.weeks, through: a.through, projectedNet: a.totals.projIn - a.totals.projOut, actualNet: a.totals.actIn - a.totals.actOut } : null,
    });
  }
  return alertItems(inputs);
}

/** Send this week's warning to everyone who can open Projections, if there's anything to warn about. */
export async function sendProjectionAlerts(now = new Date()) {
  const items = await alertsNow(now);
  if (!items.length) return { items: 0, people: 0 };
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
  const who = users.filter(u => projectionsLevel(u.role, u.permissions));
  const body = items.map(i => `• ${i.text}`).join("\n");
  await deliver(who.map(u => ({ userId: u.id, title: `Projections: ${items.length} thing${items.length === 1 ? "" : "s"} to look at this week`, body, link: "/finance?tab=projections", kind: "projections_alert" as const })));
  return { items: items.length, people: who.length };
}
