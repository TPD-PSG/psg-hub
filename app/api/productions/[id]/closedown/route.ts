// A show's Close-down (14 Dec 2026): the close-down checklist, lessons learnt, crew ratings (with
// "would you book them again") and supplier ratings. PSG staff with the show's Close-down section.
// GET everything; POST { action: "tick" | "lesson" | "deleteLesson" | "rateCrew" | "rateSupplier", … }.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { ChecklistError, applyChange, parseChecklist } from "@/lib/advancingChecklistCore";
import { CLOSE_DOWN, DebriefError, autoTicks, readLesson, readRebook } from "@/lib/closeDownCore";
import { readRating } from "@/lib/crewRatingCore";
import { outList } from "@/lib/assetOuts";

async function who(id: string) {
  const access = await requireProductionAccess(id, "closedown");
  if ("error" in access) return { error: access.error };
  if (access.role !== "admin" && access.role !== "member") return { error: NextResponse.json({ error: "Close-down is for PSG staff" }, { status: 403 }) };
  const me = await prisma.user.findUnique({ where: { id: access.userId }, select: { name: true } });
  return { userId: access.userId, admin: access.role === "admin", name: me?.name || "PSG" };
}

async function load(pid: number, userId: number, admin: boolean) {
  const p = await prisma.production.findUnique({ where: { id: pid }, select: { closeDownChecklist: true, endDate: true } });
  if (!p) return null;
  const [lessons, crew, crewRatings, supplierRatings, poSup, invSup, reportAfterEnd, allSuppliers] = await Promise.all([
    prisma.showLesson.findMany({ where: { productionId: pid }, orderBy: { createdAt: "asc" } }),
    prisma.productionCrew.findMany({ where: { productionId: pid }, select: { crewId: true, role: true, crew: { select: { name: true } } }, orderBy: { id: "asc" } }),
    prisma.showCrewRating.findMany({ where: { productionId: pid }, orderBy: { updatedAt: "desc" } }),
    prisma.supplierRating.findMany({ where: { productionId: pid }, orderBy: { updatedAt: "desc" }, include: { supplier: { select: { name: true } } } }),
    prisma.purchaseOrder.findMany({ where: { productionId: pid, supplierId: { not: null } }, select: { supplierId: true, supplier: { select: { name: true } } } }),
    prisma.companyInvoice.findMany({ where: { productionId: pid, type: "purchase", supplierId: { not: null } }, select: { supplierId: true, supplier: { select: { name: true } } } }),
    prisma.showReport.count({ where: { productionId: pid, ...(p.endDate ? { reportDate: { gte: new Date(p.endDate.getTime() - 86400e3) } } : {}) } }),
    prisma.supplier.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" }, take: 2000 }),
  ]);
  const companyKit = await outList({ productionId: pid, withBack: true }); // Assets stage 8
  // Everyone once, with every rating given
  const people = new Map<number, { crewId: number; name: string; role: string | null }>();
  for (const c of crew) if (!people.has(c.crewId)) people.set(c.crewId, { crewId: c.crewId, name: c.crew.name, role: c.role });
  const rate = (r: { id: number; score: number; note: string | null; byName: string; byUserId: number; updatedAt: Date }) => ({ id: r.id, score: r.score, note: r.note, by: r.byName, mine: r.byUserId === userId, at: r.updatedAt.toISOString() });
  // Suppliers on the show: from its POs and purchase invoices, plus any already rated
  const sup = new Map<number, string>();
  for (const x of [...poSup, ...invSup]) if (x.supplierId && x.supplier) sup.set(x.supplierId, x.supplier.name);
  for (const r of supplierRatings) sup.set(r.supplierId, r.supplier.name);
  const auto = autoTicks({ finalReport: reportAfterEnd > 0, lessons: lessons.length, crewOnShow: [...people.keys()], crewRated: crewRatings.map(r => r.crewId), suppliersRated: supplierRatings.length, companyKitSent: companyKit.length, companyKitOut: companyKit.filter(k => !k.backAt).length });
  return {
    checklist: parseChecklist(p.closeDownChecklist), auto,
    lessons: lessons.map(l => ({ id: l.id, kind: l.kind, text: l.text, fix: l.fix, by: l.authorName, at: l.createdAt.toISOString(), canDelete: admin || l.authorId === userId })),
    crew: [...people.values()].map(c => ({ ...c, ratings: crewRatings.filter(r => r.crewId === c.crewId).map(r => ({ ...rate(r), rebook: r.rebook })) })),
    suppliers: [...sup.entries()].map(([supplierId, name]) => ({ supplierId, name, ratings: supplierRatings.filter(r => r.supplierId === supplierId).map(rate) })).sort((a, b) => a.name.localeCompare(b.name)),
    allSuppliers,
    companyKit: companyKit.map(k => ({ id: k.id, number: k.asset.number, name: k.asset.name, outAt: k.outAt, dueBack: k.dueBack, backAt: k.backAt, overdue: k.overdue })),
  };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const w = await who(id); if ("error" in w) return w.error;
  const d = await load(Number(id), w.userId, w.admin);
  return d ? NextResponse.json(d) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const w = await who(id); if ("error" in w) return w.error;
  const pid = Number(id);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (b.action === "tick") {
      const p = await prisma.production.findUnique({ where: { id: pid }, select: { closeDownChecklist: true } });
      const next = applyChange(parseChecklist(p?.closeDownChecklist), b, w.name, new Date(), CLOSE_DOWN);
      await prisma.production.update({ where: { id: pid }, data: { closeDownChecklist: JSON.stringify(next) } });
    } else if (b.action === "lesson") {
      await prisma.showLesson.create({ data: { productionId: pid, ...readLesson(b), authorId: w.userId, authorName: w.name } });
    } else if (b.action === "deleteLesson") {
      const l = await prisma.showLesson.findFirst({ where: { id: Number(b.lessonId) || 0, productionId: pid } });
      if (!l) return NextResponse.json({ error: "Not found" }, { status: 404 });
      if (!w.admin && l.authorId !== w.userId) return NextResponse.json({ error: "Only whoever wrote it, or an admin, can remove it" }, { status: 403 });
      await prisma.showLesson.delete({ where: { id: l.id } });
    } else if (b.action === "rateCrew") {
      const crewId = Number(b.crewId) || 0;
      if (!(await prisma.productionCrew.count({ where: { productionId: pid, crewId } }))) return NextResponse.json({ error: "Only crew on this show can be rated here" }, { status: 400 });
      const r = readRating(b);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
      const rebook = readRebook(b.rebook);
      await prisma.showCrewRating.upsert({
        where: { productionId_crewId_byUserId: { productionId: pid, crewId, byUserId: w.userId } },
        create: { productionId: pid, crewId, byUserId: w.userId, byName: w.name, score: r.score, note: r.note, rebook },
        update: { score: r.score, note: r.note, rebook, byName: w.name },
      });
    } else if (b.action === "rateSupplier") {
      const supplierId = Number(b.supplierId) || 0;
      if (!(await prisma.supplier.count({ where: { id: supplierId } }))) return NextResponse.json({ error: "Pick a supplier" }, { status: 400 });
      const r = readRating(b);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
      await prisma.supplierRating.upsert({
        where: { supplierId_productionId_byUserId: { supplierId, productionId: pid, byUserId: w.userId } },
        create: { supplierId, productionId: pid, byUserId: w.userId, byName: w.name, score: r.score, note: r.note },
        update: { score: r.score, note: r.note, byName: w.name },
      });
    } else return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  } catch (e) {
    if (e instanceof ChecklistError || e instanceof DebriefError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  return NextResponse.json(await load(pid, w.userId, w.admin));
}
