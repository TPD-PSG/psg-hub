// The alerts strip on Home (14 Dec 2026): counts for this person, scoped the same way as the rest of Home.
import { prisma } from "./prisma";
import { canAccess, parsePerms, hiddenSectionsFor } from "./permissions";
import { companyLimit } from "./companyScope";
import { readAttention } from "./importAttention";
import { renewalAlerts, RENEWAL_DAYS } from "./renewalAlerts";
import { readJobStatus, type JobName } from "./job-status";
import { alertsFrom, type HomeAlert } from "./homeAlertsCore";

const IMPORT_JOBS: JobName[] = ["report-import", "invoice-import", "venue-onedrive"];

export async function homeAlerts(viewer: { id: number; role: string; permissions: string | null }, now = new Date()): Promise<HomeAlert[]> {
  const admin = viewer.role === "admin";
  if (!admin && viewer.role !== "member") return [];
  const perms = parsePerms(viewer.permissions);
  const seeBudget = canAccess(perms, "productions", viewer.role) && !hiddenSectionsFor(viewer.role, viewer.permissions).has("budget");
  const limit = admin ? null : await companyLimit(viewer.id);
  const soon = new Date(now.getTime() + RENEWAL_DAYS * 86400e3), stale = new Date(now.getTime() - 60 * 86400e3);
  const [over, renewals, certs, jobs, attention] = await Promise.all([
    seeBudget ? prisma.budgetLine.findMany({ where: { alertLevel: 100, production: { archived: false, team: { some: { userId: viewer.id } }, ...(limit ? { entityId: { in: limit } } : {}) } }, select: { productionId: true }, take: 100 }) : [],
    renewalAlerts(viewer, now).catch(() => []),
    // Crew qualifications and staff tickets running out in 30 days, or run out in the last 60 (older ones are
    // long known about). Their own tickets are in renewals already.
    admin ? Promise.all([
      prisma.crewQualification.findMany({ where: { expiresAt: { gte: stale, lte: soon } }, select: { expiresAt: true }, take: 500 }),
      prisma.hsTicket.findMany({ where: { expiresAt: { gte: stale, lte: soon }, NOT: { userId: viewer.id }, type: { archived: false } }, select: { expiresAt: true }, take: 500 }),
    ]).then(([a, b]) => [...a, ...b]) : [],
    admin ? (readJobStatus(prisma, now) as Promise<{ job: JobName; label: string; state: string }[]>).catch(() => []) : [],
    admin ? readAttention(prisma).catch(() => null) : null,
  ]);
  const shows = [...new Set(over.map(b => b.productionId))];
  return alertsFrom({
    overspends: over.length, overspendHref: shows.length === 1 ? `/productions/${shows[0]}?section=budget` : "/productions",
    renewalsLate: renewals.filter(r => r.late).length, renewalsDue: renewals.filter(r => !r.late).length,
    renewalsHref: renewals.length && renewals.every(r => r.href === renewals[0].href) ? renewals[0].href : "/compliance", // all one place (their tickets, or app renewals): go there
    certsLate: certs.filter(c => c.expiresAt! < now).length, certsDue: certs.filter(c => c.expiresAt! >= now).length,
    importsFailing: jobs.filter(j => IMPORT_JOBS.includes(j.job) && (j.state === "failing" || j.state === "late")).map(j => j.label),
    reportsNotImported: attention?.items.length ?? 0,
  });
}
