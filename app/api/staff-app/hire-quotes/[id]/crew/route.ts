// A confirmed crew quote's crew, for the phone app (stage 7f, 10 Dec 2026): the crew bookings started
// from it (Crew › Bookings, opened on the phone's booking screen to pick people, send for a PO and send),
// each with its places still to fill and how many are waiting on a PO, and its crew jobs' booked count.
// Staff who can open the hire's rentals space.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound } from "@/lib/rentalAccess";
import { readPlan } from "@/lib/crewPlanCore";
import { places, readIds } from "@/lib/crewPickCore";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const h = Number.isInteger(id) ? await prisma.rentalHire.findUnique({ where: { id }, select: { id: true, entityId: true, status: true } }) : null;
  if (!h) return notFound();
  const a = await staffForEntity(h.entityId);
  if ("error" in a) return a.error;
  const [plans, jobs] = await Promise.all([
    prisma.crewPlan.findMany({ where: { hireId: h.id, isTemplate: false }, orderBy: { id: "asc" },
      select: { id: true, name: true, number: true, status: true, content: true,
        picks: { select: { id: true, roleId: true, dayIds: true, status: true } } } }),
    prisma.crewJob.findMany({ where: { hireId: h.id }, select: { places: true, offers: { where: { status: "booked" }, select: { id: true } } } }),
  ]);
  // Freelancers' POs on these bookings (Send for PO)
  const pos = plans.length ? await prisma.purchaseOrder.findMany({ where: { crewPlanId: { in: plans.map(p => p.id) }, status: { not: "cancelled" } }, select: { crewPlanId: true, status: true } }) : [];
  return NextResponse.json({
    status: h.status,
    bookings: plans.map(p => {
      const mine = pos.filter(x => x.crewPlanId === p.id);
      const pl = places(readPlan(p.content), p.picks.map(k => ({ ...k, dayIds: readIds(k.dayIds) })));
      return {
        id: p.id, name: p.name, number: p.number, status: p.status,
        needed: pl.reduce((s, x) => s + x.needed, 0), open: pl.reduce((s, x) => s + x.open, 0),
        poWaiting: mine.filter(x => x.status === "awaiting_approval").length,
        poApproved: mine.filter(x => ["approved", "ordered", "delivered"].includes(x.status)).length,
      };
    }),
    jobs: { places: jobs.reduce((s, j) => s + j.places, 0), booked: jobs.reduce((s, j) => s + j.offers.length, 0), count: jobs.length },
  });
}
