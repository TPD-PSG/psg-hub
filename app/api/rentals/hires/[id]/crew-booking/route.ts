// Send to Crew bookings (11 Dec 2026, Toby): a crew quote's lines start a booking before it's confirmed, so
// people can be pencilled. The booking then follows the quote's changes, and confirming the quote sets it
// to Confirmed. A hire that already has a booking gets that one back.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { bookingForHire } from "@/lib/crewPlans";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = await prisma.rentalHire.findUnique({ where: { id: parseInt((await params).id) }, select: { id: true, entityId: true, status: true } });
  if (!h) return notFound();
  const a = await staffForEntity(h.entityId);
  if ("error" in a) return a.error;
  if (!["quote", "confirmed", "out"].includes(h.status)) return bad("Only a quote or a confirmed job can go to Crew bookings");
  const r = await bookingForHire(h.id, a.user.userId, { early: true });
  if (!r.id) return bad(r.error === "That hire has no crew lines" ? "Add the crew first: this quote has no crew lines" : r.error ?? "That didn't work. Try again.");
  return NextResponse.json({ bookingId: r.id });
}
