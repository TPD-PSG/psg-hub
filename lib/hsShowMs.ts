// Group H&S stage 7 (11 Dec 2026): method statements in a show's H&S pack (board 12). The sequence with
// who does each step, the pack's RAs it follows, PPE, equipment and tickets needed; signed off like the
// pack: written → reviewed by PSG's competent person → countersigned by a director. Any change takes
// its sign-off (and the pack's) off.
import { prisma } from "@/lib/prisma";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { resetPackSignoff } from "@/lib/hsShow";
import { msProblems, packStatus, readIds, readSteps, shortRef } from "@/lib/hsShowCore";
import { psgHsCompany } from "@/lib/hsShow";

export async function msDetail(id: number, userId: number, role: string) {
  const ms = await prisma.hsMethodStatement.findUnique({
    where: { id },
    include: { pack: { select: { id: true, companyId: true, productionId: true, competentUserId: true, competentName: true, competentQual: true, production: { select: { name: true, logoUrl: true } }, company: { select: { name: true } }, ras: { where: { status: { not: "archived" } }, orderBy: { ref: "asc" }, select: { id: true, ref: true, title: true, phase: true } } } } },
  });
  if (!ms) return null;
  const access = await hsAccess(userId, role);
  const hsEditor = canEdit(access, ms.pack.companyId);
  const steps = readSteps(ms.steps), raIds = readIds(ms.raIds);
  const { counterSignature, ...rest } = ms;
  return {
    ms: { ...rest, steps, raIds, status: packStatus(ms), signedWithSignature: !!counterSignature },
    showLogoUrl: ms.pack.production.logoUrl,
    ras: ms.pack.ras.map(r => ({ id: r.id, ref: r.ref, short: shortRef(r.ref), title: r.title, phase: r.phase })),
    problems: msProblems({ title: ms.title, steps, raIds, ppe: ms.ppe }),
    me: { id: userId, admin: access.admin, hsEditor, review: hsEditor || ms.pack.competentUserId === userId, editLibrary: canEdit(access, (await psgHsCompany())?.id ?? 0) },
  };
}
export type MsDetail = NonNullable<Awaited<ReturnType<typeof msDetail>>>;

export async function createMs(packId: number, title: string, userId: number) {
  const top = await prisma.hsMethodStatement.aggregate({ where: { packId }, _max: { number: true } });
  const ms = await prisma.hsMethodStatement.create({ data: { packId, number: (top._max.number ?? 0) + 1, title, createdById: userId } });
  await resetPackSignoff(packId);
  return ms;
}

const SIGNOFF_OFF = { writtenById: null, writtenName: null, writtenAt: null, reviewedById: null, reviewedName: null, reviewedAt: null, counterById: null, counterName: null, counterSignature: null, counterAt: null };
export async function saveMs(ms: { id: number; packId: number }, b: Record<string, unknown>) {
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const title = text(b.title, 160);
  if (!title) return { error: "What's the activity?" } as const;
  const packRas = (await prisma.hsRiskAssessment.findMany({ where: { packId: ms.packId }, select: { id: true } })).map(r => r.id);
  const raIds = readIds(b.raIds).filter(id => packRas.includes(id));
  await prisma.hsMethodStatement.update({ where: { id: ms.id }, data: {
    title, summary: text(b.summary, 300), steps: JSON.stringify(readSteps(b.steps)), raIds: JSON.stringify(raIds),
    ppe: text(b.ppe, 500), equipment: text(b.equipment, 500), tickets: text(b.tickets, 500), ...SIGNOFF_OFF,
  } });
  await resetPackSignoff(ms.packId);
  return { ok: true } as const;
}
