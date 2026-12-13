// Finance › Projections (12 Dec 2026): the companies that keep their own books and each one's
// projections by year, with their saved versions (newest first). Admins and the Projections tick.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { projectionCompanies } from "@/lib/projectionsData";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const [companies, projections] = await Promise.all([
    projectionCompanies(),
    prisma.projection.findMany({
      orderBy: [{ yearEnd: "asc" }],
      select: {
        id: true, entityId: true, yearEnd: true, mainVersionId: true,
        versions: { orderBy: { number: "desc" }, select: { id: true, number: true, label: true, source: true, createdAt: true, signedAt: true, actualWeeks: true, createdBy: { select: { name: true } }, _count: { select: { lines: true, staff: true } } } },
      },
    }),
  ]);
  return NextResponse.json({
    companies, canEdit: who.canEdit, seeSalaries: who.seeSalaries, admin: who.admin,
    projections: projections.map(p => ({
      id: p.id, entityId: p.entityId, yearEnd: p.yearEnd.toISOString().slice(0, 10),
      // 13 Dec 2026: the main version (marked, or else the newest)
      mainId: (p.versions.find(v => v.id === p.mainVersionId) ?? p.versions[0])?.id ?? null, mainMarked: p.versions.some(v => v.id === p.mainVersionId),
      versions: p.versions.map(v => ({ id: v.id, number: v.number, label: v.label, source: v.source, createdAt: v.createdAt.toISOString(), by: v.createdBy?.name ?? null, lines: v._count.lines, staff: v._count.staff, signed: !!v.signedAt, real: v.actualWeeks > 0 })),
    })),
  });
}
