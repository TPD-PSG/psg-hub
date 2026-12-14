import { geoFields } from "@/lib/placeGeo"; // map positions worldwide, 14 Dec 2026
import { NextRequest, NextResponse } from "next/server";
import { supplierIdOf } from "@/lib/venueDirectoryCore";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { VENUE_FULL } from "@/lib/venueSelect";
import { readCheckList } from "@/lib/venueSizesCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // ?list=1: the list only (round 4 audit: the Venues page was 727 KB before it did anything);
  // a venue's spec, notes and contacts come from /api/venues/[id] when it's opened
  if (new URL(req.url).searchParams.get("list") === "1") {
    const rows = await prisma.venue.findMany({
      select: { id: true, name: true, type: true, city: true, address: true, postcode: true, aliases: true, phone: true, email: true, website: true, capacity: true, techSpecName: true, techSpecMime: true, dropOff: true, sizesToCheck: true, _count: { select: { contacts: true } } },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(rows.map(({ sizesToCheck, ...v }) => ({ ...v, sizesToCheckCount: readCheckList(sizesToCheck).length, techNotes: null, techSpecs: null, notes: null, contacts: [], partial: true })));
  }
  const venues = await prisma.venue.findMany({ select: VENUE_FULL, orderBy: { name: "asc" } });
  return NextResponse.json(venues);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { name: "Add the venue's name" });
  if (bad) return bad;
  const venue = await prisma.venue.create({
    data: {
      ...geoFields(body),
      name: body.name,
      type: body.type || "other",
      city: body.city || null,
      address: body.address || null,
      postcode: body.postcode || null,
      phone: body.phone || null,
      email: body.email || null,
      website: body.website || null,
      techSpecUrl: typeof body.techSpecUrl === "string" && /^https?:\/\/\S+$/i.test(body.techSpecUrl.trim()) ? body.techSpecUrl.trim().slice(0, 1000) : null,
      capacity: body.capacity ? Number(body.capacity) : null,
      techNotes: body.techNotes || null,
      notes: body.notes || null,
      supplierId: supplierIdOf(body.supplierId),
    },
    include: { contacts: true, _count: { select: { contacts: true } } },
  });
  return NextResponse.json(venue, { status: 201 });
}
