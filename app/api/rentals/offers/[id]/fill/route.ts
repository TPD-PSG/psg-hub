// Add the quiet kit for the offer's dates to it, at the suggested % off (kit already on it stays as it is).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound } from "@/lib/rentalAccess";
import { fillOffer } from "@/lib/rentalOffers";
import { pingRentalsSites } from "@/lib/rentalsWeb";
import { OFFER_SELECT } from "@/lib/rentalOfferApi";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseInt((await params).id);
  const o = Number.isInteger(id) ? await prisma.rentalOffer.findUnique({ where: { id }, select: { id: true, entityId: true, status: true } }) : null;
  if (!o) return notFound();
  const a = await staffForEntity(o.entityId);
  if ("error" in a) return a.error;
  const added = await fillOffer(o.id);
  if (added && o.status === "approved") pingRentalsSites();
  return NextResponse.json({ added, offer: await prisma.rentalOffer.findUnique({ where: { id: o.id }, select: OFFER_SELECT }) });
}
