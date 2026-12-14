// Which PSG companies have used each crew member (14 Dec 2026): confirmed crew bookings (the booking's
// company, else its show's or job's) and their crew places on shows.
import { prisma } from "@/lib/prisma";
import { companiesByCrew, type CompanyUse, type Use } from "@/lib/crewCompaniesCore";

export async function crewCompanies(): Promise<Record<number, CompanyUse[]>> {
  const [picks, places, entities] = await Promise.all([
    prisma.crewPlanPick.findMany({
      where: { crewId: { not: null }, status: "confirmed", plan: { status: { not: "cancelled" }, isTemplate: false } },
      select: { crewId: true, updatedAt: true, plan: { select: { entityId: true, createdAt: true, production: { select: { entityId: true, startDate: true } }, job: { select: { entityId: true, startDate: true } } } } },
      take: 50000,
    }),
    prisma.productionCrew.findMany({ select: { crewId: true, startDate: true, production: { select: { entityId: true, startDate: true } } }, take: 50000 }),
    prisma.entity.findMany({ select: { id: true, name: true, shortName: true, color: true } }),
  ]);
  const uses: Use[] = [
    ...picks.map(p => ({ crewId: p.crewId!, entityId: p.plan.entityId ?? p.plan.production?.entityId ?? p.plan.job?.entityId ?? null, at: p.plan.production?.startDate ?? p.plan.job?.startDate ?? p.plan.createdAt })),
    ...places.map(p => ({ crewId: p.crewId, entityId: p.production.entityId, at: p.startDate ?? p.production.startDate })),
  ];
  const names = new Map(entities.map(e => [e.id, { name: e.shortName || e.name, color: e.color }]));
  return Object.fromEntries(companiesByCrew(uses, names));
}
