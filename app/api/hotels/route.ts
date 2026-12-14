import { geoFields } from "@/lib/placeGeo"; // map positions worldwide, 14 Dec 2026
import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { isPlaceId } from "@/lib/googlePlacesCore";
import { readHotelRatings } from "@/lib/geoCore";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const hotels = await prisma.hotel.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { bookings: true } } },
  });
  return NextResponse.json(hotels);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { name: "Add the hotel's name" });
  if (bad) return bad;
  // Found on Google (8 Dec 2026): if it's already in the directory, that one
  const googlePlaceId = isPlaceId(body.googlePlaceId) ? body.googlePlaceId : null;
  const known = googlePlaceId ? await prisma.hotel.findUnique({ where: { googlePlaceId } }) : null;
  if (known) return NextResponse.json({ ...known, existing: true }, { status: 200 });
  const rated = readHotelRatings(body);
  if ("error" in rated) return NextResponse.json({ error: rated.error }, { status: 400 });
  const hotel = await prisma.hotel.create({
    data: {
      ...geoFields(body),
      name:    body.name,
      city:    body.city || null,
      address: body.address || null,
      postcode: typeof body.postcode === "string" && body.postcode.trim() ? body.postcode.trim().toUpperCase().slice(0, 12) : null,
      phone:   body.phone || null,
      email:   body.email || null,
      website: body.website || null,
      notes:   body.notes || null,
      googlePlaceId,
      ...rated,
    },
  });
  return NextResponse.json(hotel, { status: 201 });
}
