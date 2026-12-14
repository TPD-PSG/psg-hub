// Production riders stage 3 (14 Dec 2026): each venue's own version of the rider. GET: anyone who can open
// the Rider section, every venue (a tour's stops, or the show's own venue) with its notes and crew calls.
// PUT { tourStopId: number | null, notes: { sectionId: text }, crewCalls: [...] | null }: PSG staff.
// PATCH { tourStopId: number | null, read: true }: PSG staff have read the venue's answers (stage 5).
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { RiderInputError, cleanCrewCalls, cleanVenueNotes, fromRow } from "@/lib/riderCore";
import { listVenues } from "./list";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  const staff = access.role === "admin" || access.role === "member";
  const list = await listVenues(Number(id), staff);
  if (!list) return NextResponse.json({ error: "This show has no rider yet" }, { status: 404 });
  return NextResponse.json(list);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  if (access.role !== "admin" && access.role !== "member") return NextResponse.json({ error: "Only PSG staff can change a venue's rider" }, { status: 403 });
  const productionId = Number(id);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
  const prod = await prisma.production.findUnique({ where: { id: productionId }, select: { isTour: true, rider: true } });
  if (!prod?.rider) return NextResponse.json({ error: "This show has no rider yet" }, { status: 404 });
  const rider = prod.rider;

  const tourStopId = body.tourStopId == null ? null : Number(body.tourStopId);
  if (tourStopId !== null) {
    if (!prod.isTour) return NextResponse.json({ error: "This show isn't a tour" }, { status: 400 });
    const stop = Number.isInteger(tourStopId) ? await prisma.tourStop.findUnique({ where: { id: tourStopId }, select: { productionId: true } }) : null;
    if (!stop || stop.productionId !== productionId) return NextResponse.json({ error: "That tour stop isn't on this show" }, { status: 400 });
  } else if (prod.isTour) return NextResponse.json({ error: "Pick a tour stop" }, { status: 400 });

  const sectionIds = fromRow(rider).sections.map(s => s.id);
  let notes: Record<string, string>, crewCalls: string | null;
  try {
    notes = cleanVenueNotes(body.notes, sectionIds);
    crewCalls = Array.isArray(body.crewCalls) ? JSON.stringify(cleanCrewCalls(body.crewCalls)) : null;
  } catch (e) {
    if (e instanceof RiderInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  const data = { notes: JSON.stringify(notes), crewCalls };
  const existing = await prisma.riderVenue.findFirst({ where: { riderId: rider.id, tourStopId }, select: { id: true, sentAt: true } });
  if (existing) await prisma.riderVenue.update({ where: { id: existing.id }, data });
  else await prisma.riderVenue.create({ data: { riderId: rider.id, tourStopId, ...data } });
  // Changed after it went to this venue: it goes out again as the next version
  if (existing?.sentAt && rider.sentAt) await prisma.productionRider.update({ where: { id: rider.id }, data: { changedAt: new Date() } });
  return NextResponse.json(await listVenues(productionId, true));
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  if (access.role !== "admin" && access.role !== "member") return NextResponse.json({ error: "Only PSG staff can do this" }, { status: 403 });
  const productionId = Number(id);
  const body = await req.json().catch(() => ({}));
  const rider = await prisma.productionRider.findUnique({ where: { productionId }, select: { id: true } });
  if (!rider) return NextResponse.json({ error: "This show has no rider yet" }, { status: 404 });
  const tourStopId = body?.tourStopId == null ? null : Number(body.tourStopId);
  if (body?.read !== true) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  await prisma.riderReply.updateMany({ where: { seenAt: null, riderVenue: { riderId: rider.id, tourStopId } }, data: { seenAt: new Date() } });
  return NextResponse.json(await listVenues(productionId, true));
}
