import { geoFields } from "@/lib/placeGeo"; // map positions worldwide, 14 Dec 2026
import { NextRequest, NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { removeFile } from "@/lib/storage";
import { VENUE_FULL } from "@/lib/venueSelect";
import { supplierIdOf } from "@/lib/venueDirectoryCore";

/** One venue in full, for the Venues page when it's opened (round 4 audit). */
/** A tech spec link: a web link, or nothing. */
const webLink = (v: unknown) => typeof v === "string" && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim().slice(0, 1000) : null;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const v = Number.isInteger(id) ? await prisma.venue.findUnique({ where: { id }, select: VENUE_FULL }) : null;
  return v ? NextResponse.json(v) : NextResponse.json({ error: "Venue not found" }, { status: 404 });
}

export async function PUT(req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { name: "The name can't be blank" });
  if (blank) return blank;
  const was = await prisma.venue.findUnique({ where: { id: Number(id) }, select: { address: true, city: true, postcode: true } });
  const venue = await prisma.venue.update({
    where: { id: Number(id) },
    data: {
      ...geoFields(body, was),
      name: body.name ?? undefined,
      type: body.type ?? undefined,
      city: body.city ?? undefined,
      address: body.address ?? undefined,
      postcode: body.postcode ?? undefined,
      phone: body.phone ?? undefined,
      email: body.email ?? undefined,
      website: body.website ?? undefined,
      techSpecUrl: body.techSpecUrl === undefined ? undefined : webLink(body.techSpecUrl),
      capacity: body.capacity !== undefined ? (body.capacity ? Number(body.capacity) : null) : undefined,
      techNotes: body.techNotes ?? undefined,
      notes: body.notes ?? undefined,
      supplierId: body.supplierId === undefined ? undefined : supplierIdOf(body.supplierId),
    },
    include: { contacts: true, dropOff: true, _count: { select: { contacts: true } } },
  });
  // Don't send the stored tech-spec file back on every save
  const { techSpecFile, techSpecFileKey, ...rest } = venue;
  return NextResponse.json({ ...rest, hasTechSpecFile: !!(techSpecFile || techSpecFileKey) });
}

export async function DELETE(_req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const venueId = Number(id);
  // Don't silently wipe tour dates: refuse while any tour stop uses this venue
  const stops = await prisma.tourStop.findMany({
    where: { venueId },
    select: { production: { select: { name: true } } },
  });
  if (stops.length) {
    const names = [...new Set(stops.map(s => s.production?.name).filter(Boolean))];
    return NextResponse.json({
      error: `This venue is on ${stops.length} tour date${stops.length === 1 ? "" : "s"}${names.length ? ` (${names.join(", ")})` : ""}. Remove or move those tour dates first.`,
    }, { status: 409 });
  }
  // Note the venue's stored files so they can be removed from R2 once the rows are gone
  const files = await prisma.venue.findUnique({ where: { id: venueId }, select: { techSpecFileKey: true, documents: { select: { fileKey: true } } } });
  await prisma.venueContact.deleteMany({ where: { venueId } });
  await prisma.venue.delete({ where: { id: venueId } });
  for (const key of [files?.techSpecFileKey, ...(files?.documents ?? []).map(d => d.fileKey)]) await removeFile(key);
  return NextResponse.json({ ok: true });
}
