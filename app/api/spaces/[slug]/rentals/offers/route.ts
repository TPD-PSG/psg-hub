// Weekly offers in a rentals space (rentals website stage 4, 11 Dec 2026). GET: offers not yet over,
// and the last few that are. POST { startsOn?, endsOn?, fill? }: a new draft offer (the next 4 weeks
// from Friday unless given), filled with the quiet kit unless fill is false.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { fillOffer, offerSettings } from "@/lib/rentalOffers";
import { checkOfferDates, defaultOfferDates, ukToday } from "@/lib/rentalOffersCore";
import { OFFER_SELECT } from "@/lib/rentalOfferApi";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const today = new Date(`${ukToday()}T00:00:00Z`);
  const [current, past, settings] = await Promise.all([
    prisma.rentalOffer.findMany({ where: { entityId: s.space.id, endsOn: { gte: today } }, orderBy: { startsOn: "asc" }, select: OFFER_SELECT }),
    prisma.rentalOffer.findMany({ where: { entityId: s.space.id, endsOn: { lt: today } }, orderBy: { endsOn: "desc" }, take: 6, select: OFFER_SELECT }),
    offerSettings(s.space.id),
  ]);
  return NextResponse.json({ current, past, settings, today: ukToday() });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const d = defaultOfferDates();
  const from = typeof b.startsOn === "string" ? b.startsOn : d.from, to = typeof b.endsOn === "string" ? b.endsOn : d.to;
  const err = checkOfferDates(from, to, ukToday());
  if (err) return bad(err);
  const o = await prisma.rentalOffer.create({ data: { entityId: s.space.id, startsOn: new Date(`${from}T00:00:00Z`), endsOn: new Date(`${to}T00:00:00Z`) } });
  const added = b.fill === false ? 0 : await fillOffer(o.id);
  return NextResponse.json({ offer: await prisma.rentalOffer.findUnique({ where: { id: o.id }, select: OFFER_SELECT }), added }, { status: 201 });
}
