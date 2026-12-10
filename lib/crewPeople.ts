// Replacing TeamTrack, stage 1a (7 Dec 2026): the person's profile page. The proxy already lets only
// staff with the Crew area change anything here (Productions can look); this adds who did it, the
// profile itself and the file rules for qualification copies.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { myCompanyLimit, productionWhere } from "@/lib/companyScope";
import { qualState, readSkills } from "@/lib/crewCore";
import { londonToday } from "@/lib/today";

export const QUAL_FILE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];
export const QUAL_FILE_MAX = 10 * 1024 * 1024;

export async function crewUser(): Promise<{ userId: number; canEdit: boolean } | { error: NextResponse }> {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  const role = u.role ?? "";
  return { userId: Number(u.id), canEdit: role === "admin" || canAccess(parsePerms(u.permissions), "crew", role) };
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export const QUAL_SELECT = {
  id: true, kind: true, title: true, number: true, issuedAt: true, expiresAt: true, fileName: true, mime: true, createdAt: true,
  addedBy: { select: { name: true } },
} as const;

export function qualView(q: { id: number; kind: string; title: string; number: string | null; issuedAt: Date | null; expiresAt: Date | null; fileName: string | null; mime: string | null; createdAt: Date; addedBy: { name: string | null } | null }) {
  return {
    id: q.id, kind: q.kind, title: q.title, number: q.number,
    issuedAt: day(q.issuedAt), expiresAt: day(q.expiresAt), state: qualState(q.expiresAt),
    file: q.fileName ? { name: q.fileName, mime: q.mime } : null,
    addedBy: q.addedBy?.name ?? null, createdAt: q.createdAt.toISOString(),
  };
}

/** Everything the profile page shows, or null when there's no such person. */
export async function crewProfile(id: number, canEdit: boolean) {
  const limit = await myCompanyLimit();
  const m = await prisma.crew.findUnique({
    where: { id },
    omit: { insuranceData: true, detailsToken: true },
    include: {
      qualifications: { select: QUAL_SELECT, orderBy: [{ expiresAt: "asc" }, { title: "asc" }] },
      unavailable: { orderBy: { startDate: "asc" }, include: { addedBy: { select: { name: true } } } },
      productions: { where: productionWhere(limit), include: { production: { select: { id: true, name: true } } }, orderBy: { startDate: "desc" } },
      offers: {
        where: { status: "booked" },
        include: { job: { select: { id: true, role: true, date: true, hire: { select: { number: true, title: true, entityId: true } }, production: { select: { id: true, name: true, entityId: true } } } } },
        orderBy: { job: { date: "desc" } },
        take: 100,
      },
    },
  });
  if (!m) return null;
  const today = londonToday();
  const seen = (entityId: number | null | undefined) => limit === null || (entityId != null && limit.includes(entityId));
  const jobs = m.offers
    .filter(o => (o.job.production ? seen(o.job.production.entityId) : o.job.hire ? seen(o.job.hire.entityId) : true))
    .map(o => ({
      date: day(o.job.date)!, role: o.job.role,
      what: o.job.production ? o.job.production.name : o.job.hire ? `${o.job.hire.number} ${o.job.hire.title}` : "Crew job",
      productionId: o.job.production?.id ?? null,
    }));
  return {
    id: m.id, name: m.name, discipline: m.discipline, skills: readSkills(m.skills),
    phone: m.phone, email: m.email, company: m.company, workerType: m.workerType, worksFor: m.worksFor, isFreelance: m.isFreelance,
    notes: m.notes,
    insurance: { provider: m.insuranceProvider, policyNo: m.insurancePolicyNo, coverType: m.insuranceCoverType, expiresAt: day(m.insuranceExpiry), state: qualState(m.insuranceExpiry), copy: m.insuranceFileName ? { name: m.insuranceFileName } : null, byThemselves: m.insuranceByThemselves, addedAt: m.insuranceAddedAt?.toISOString() ?? null },
    qualifications: m.qualifications.map(qualView),
    unavailable: m.unavailable.map(u => ({ id: u.id, startDate: day(u.startDate)!, endDate: day(u.endDate)!, reason: u.reason, addedBy: u.addedBy?.name ?? null, past: day(u.endDate)! < today })),
    productions: m.productions.map(p => ({ id: p.production.id, name: p.production.name, role: p.role, startDate: day(p.startDate), endDate: day(p.endDate) })),
    jobs,
    canEdit,
  };
}
