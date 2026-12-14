// Venue pack per tour stop (14 Dec 2026): everything for one stop, shaped for the PDF made in the browser.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRecordAccess } from "@/lib/access";
import { buildVenuePack, overlaps } from "@/lib/venuePackCore";
import { cleanVenueNotes, fromRow, readJson, riderForVenue, cleanCrewCalls } from "@/lib/riderCore";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("tourStop", id);
  if ("error" in rec) return rec.error;
  const stop = await prisma.tourStop.findUnique({
    where: { id: Number(id) },
    include: {
      production: { select: { id: true, name: true, logoUrl: true } },
      venue: { include: { dropOff: true, detail: true, contacts: { orderBy: { name: "asc" } }, fitNotes: { orderBy: { createdAt: "desc" }, take: 20, select: { text: true, createdAt: true } } } },
      riderVenue: true,
    },
  });
  if (!stop) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [riderRow, bookings] = await Promise.all([
    prisma.productionRider.findUnique({ where: { productionId: stop.productionId } }),
    prisma.hotelBooking.findMany({ where: { productionId: stop.productionId }, include: { hotel: { select: { name: true, address: true, postcode: true, phone: true } } }, orderBy: [{ checkIn: "asc" }, { guestName: "asc" }] }),
  ]);
  const from = stop.loadInDate ?? stop.startDate ?? stop.performanceStart, to = stop.endDate ?? stop.performanceEnd ?? from;
  let rider = null as null | { sections: ReturnType<typeof fromRow>["sections"]; crewCalls: ReturnType<typeof fromRow>["crewCalls"] };
  let venueNotes: Record<string, string> = {};
  if (riderRow) {
    const r = fromRow(riderRow);
    const own = stop.riderVenue?.crewCalls ? cleanCrewCalls(readJson(stop.riderVenue.crewCalls, [])) : null;
    const forVenue = riderForVenue(r, { crewCalls: own && own.length ? own : null });
    rider = { sections: forVenue.sections, crewCalls: forVenue.crewCalls };
    venueNotes = cleanVenueNotes(readJson(stop.riderVenue?.notes, {}), r.sections.map(x => x.id));
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the logo's bytes stay out of the pack
  const { dropOff, detail, contacts, fitNotes, logoData: _l, ...venue } = stop.venue;
  return NextResponse.json(buildVenuePack({
    production: stop.production, stop, venue: venue as never, dropOff, detail, contacts, rider, venueNotes, getInNotes: fitNotes,
    hotels: bookings.filter(b => overlaps(b, from, to)),
  }));
}
