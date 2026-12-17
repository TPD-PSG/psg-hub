// Rentals & Crew reports (3 Dec 2026): kit use, revenue, margin and crew for ?from=YYYY-MM-DD&to=YYYY-MM-DD
// (default: the last 12 months, to the end of this one). The sums are in lib/rentalReports.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad, parseDay } from "@/lib/rentalAccess";
import { rentalReports, COUNTED } from "@/lib/rentalReports";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const q = new URL(req.url).searchParams;
  const now = new Date();
  const from = q.get("from") ? parseDay(q.get("from")) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const to = q.get("to") ? parseDay(q.get("to")) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
  if (!from || !to) return bad("Give the dates as YYYY-MM-DD");
  if (to < from) return bad("The end date is before the start");
  if (to.getTime() - from.getTime() > 3 * 366 * 86_400_000) return bad("Up to 3 years at a time");
  const entityId = s.space.id;
  const [hires, products, bookings] = await Promise.all([
    prisma.rentalHire.findMany({
      where: { entityId, OR: [{ status: { in: [...COUNTED, "quote"] }, outDate: { gte: from, lte: to } }, { status: { in: COUNTED }, outDate: { lte: to }, returnDate: { gte: from } }] },
      select: {
        id: true, number: true, title: true, status: true, clientName: true, outDate: true, returnDate: true, chargeDays: true, chargeWeeks: true, rateBasis: true, discountPct: true, dealPrice: true, vatRate: true,
        lines: { select: { productId: true, quantity: true, dayRate: true, weekRate: true, unitPrice: true, discountPct: true, sectionId: true, rateBasis: true } },
        charges: { select: { quantity: true, unitPrice: true, unitCost: true, sectionId: true, crewJobId: true } },
        sections: { select: { id: true, name: true, outDate: true, returnDate: true, chargeDays: true, chargeWeeks: true } },
        subHires: { select: { productId: true, quantity: true, cost: true, sectionId: true } },
        costs: { select: { quantity: true, unitCost: true, sectionId: true } },
      },
    }),
    prisma.rentalProduct.findMany({ where: { entityId }, select: { id: true, name: true, category: true, replacementCost: true, archived: true, _count: { select: { units: { where: { status: { notIn: ["retired", "lost"] } } } } } }, orderBy: { name: "asc" } }),
    prisma.crewOffer.findMany({ where: { status: "booked", job: { date: { gte: from, lte: to }, hire: { entityId } } }, select: { crewId: true, crew: { select: { name: true } }, job: { select: { hireId: true, date: true, payRate: true, payUnit: true, hours: true, chargeRate: true, runDays: true } } } }),
  ]);
  const repairs = await prisma.rentalRepair.findMany({ where: { entityId, cost: { not: null }, OR: [{ createdAt: { gte: from, lte: new Date(to.getTime() + 86_399_999) } }, { hireId: { in: hires.map(h => h.id) } }] }, select: { hireId: true, cost: true, createdAt: true, unit: { select: { productId: true } } } });
  const report = rentalReports({
    from, to, hires,
    products: products.filter(p => !p.archived || p._count.units > 0).map(p => ({ id: p.id, name: p.name, category: p.category, replacementCost: p.replacementCost, owned: p._count.units })),
    repairs: repairs.map(r => ({ hireId: r.hireId, cost: r.cost, createdAt: r.createdAt, productId: r.unit.productId })),
    bookings: bookings.map(b => ({ crewId: b.crewId, crewName: b.crew.name, hireId: b.job.hireId!, date: b.job.date, payRate: b.job.payRate, payUnit: b.job.payUnit, hours: b.job.hours, chargeRate: b.job.chargeRate, runDays: b.job.runDays })),
  });
  return NextResponse.json({ space: { name: s.space.name }, ...report });
}
