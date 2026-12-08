import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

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
  const hotel = await prisma.hotel.create({
    data: {
      name:    body.name,
      city:    body.city || null,
      address: body.address || null,
      postcode: typeof body.postcode === "string" && body.postcode.trim() ? body.postcode.trim().toUpperCase().slice(0, 12) : null,
      phone:   body.phone || null,
      email:   body.email || null,
      website: body.website || null,
      notes:   body.notes || null,
    },
  });
  return NextResponse.json(hotel, { status: 201 });
}
