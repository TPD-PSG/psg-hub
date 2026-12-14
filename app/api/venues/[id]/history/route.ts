// Shows at this venue (14 Dec 2026): shows based here and tour stops here, past and coming, for PSG staff. Shows of companies they can't see are left out.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { entityWhere, myCompanyLimit } from "@/lib/companyScope";
import { isStaffRole } from "@/lib/spaceStaffPage";
import { venueVisits, type VisitIn } from "@/lib/venueHistoryCore";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isStaffRole((session.user as { role?: string }).role)) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const id = Number((await params).id) || 0;
  if (!(await prisma.venue.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const limit = await myCompanyLimit();
  const co = { select: { shortName: true, name: true } } as const;
  const [homes, stops] = await Promise.all([
    prisma.production.findMany({ where: { venueId: id, ...entityWhere(limit) }, select: { id: true, name: true, startDate: true, endDate: true, entity: co }, take: 500 }),
    prisma.tourStop.findMany({ where: { venueId: id, production: entityWhere(limit) }, select: { startDate: true, endDate: true, loadInDate: true, production: { select: { id: true, name: true, entity: co } } }, take: 500 }),
  ]);
  const name = (e: { shortName: string | null; name: string } | null) => (e ? e.shortName || e.name : null);
  const rows: VisitIn[] = [
    ...homes.map(p => ({ productionId: p.id, name: p.name, company: name(p.entity), from: p.startDate, to: p.endDate, kind: "show" as const })),
    ...stops.map(s => ({ productionId: s.production.id, name: s.production.name, company: name(s.production.entity), from: s.loadInDate ?? s.startDate, to: s.endDate, kind: "tour" as const })),
  ];
  return NextResponse.json({ visits: venueVisits(rows, new Date()) });
}
