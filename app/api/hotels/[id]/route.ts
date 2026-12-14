import { geoFields } from "@/lib/placeGeo"; // map positions worldwide, 14 Dec 2026
import { NextRequest, NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { readHotelRatings } from "@/lib/geoCore";

export async function PUT(req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { name: "The name can't be blank" });
  if (blank) return blank;
  // Ratings (14 Dec 2026): only changed when the form sends them
  const rated = "stars" in body || "teamRating" in body || "teamNote" in body ? readHotelRatings(body) : null;
  if (rated && "error" in rated) return NextResponse.json({ error: rated.error }, { status: 400 });
  const was = await prisma.hotel.findUnique({ where: { id: Number(id) }, select: { address: true, city: true, postcode: true } });
  const hotel = await prisma.hotel.update({
    where: { id: Number(id) },
    data: {
      ...geoFields(body, was),
      name:    body.name,
      city:    body.city || null,
      address: body.address || null,
      postcode: typeof body.postcode === "string" && body.postcode.trim() ? body.postcode.trim().toUpperCase().slice(0, 12) : null,
      phone:   body.phone || null,
      email:   body.email || null,
      website: body.website || null,
      notes:   body.notes || null,
      ...(rated ?? {}),
    },
  });
  return NextResponse.json(hotel);
}

export async function DELETE(_: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  await prisma.hotel.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
