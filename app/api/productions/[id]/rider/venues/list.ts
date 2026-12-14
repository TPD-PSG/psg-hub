// Production riders stage 3: every venue the show's rider goes to, with that venue's own changes. A tour's
// stops in order; a show that isn't touring has its own venue (no tour stop).
import { prisma } from "@/lib/prisma";
import { hubUrl } from "@/lib/recruitmentOffers";
import { cleanCrewCalls, latestReplies, readJson } from "@/lib/riderCore";

export type VenueRow = {
  tourStopId: number | null; stopNumber: number | null; venueId: number | null; venueName: string; city: string | null;
  startDate: Date | null; advancingStatus: string;
  notes: Record<string, string>; crewCalls: ReturnType<typeof cleanCrewCalls> | null; updatedAt: Date | null;
  // Stage 4: the last sending, and (staff only) the venue's link
  sentAt: Date | null; sentVersion: number | null; viewedAt: Date | null; link?: string | null;
  // Stage 5: the venue's answers, the newest per section, and how many PSG hasn't read
  replies: Record<string, Reply>; unread: number; problems: number;
};
type Reply = { id: number; sectionId: string; status: string; text: string | null; name: string; version: number; seenAt: Date | null; createdAt: Date };

export async function listVenues(productionId: number, staff: boolean): Promise<VenueRow[] | null> {
  const prod = await prisma.production.findUnique({
    where: { id: productionId },
    select: {
      isTour: true, venue: true, venueId: true, advancingStatus: true, startDate: true,
      venueRef: { select: { name: true, city: true } },
      tourStops: { select: { id: true, stopNumber: true, startDate: true, advancingStatus: true, venue: { select: { id: true, name: true, city: true } } }, orderBy: [{ stopNumber: "asc" }, { startDate: "asc" }] },
      rider: { select: { id: true, venues: { include: { replies: { select: { id: true, sectionId: true, status: true, text: true, name: true, version: true, seenAt: true, createdAt: true }, orderBy: { createdAt: "asc" } } } } } },
    },
  });
  if (!prod?.rider) return null;
  const byStop = new Map(prod.rider.venues.map(v => [v.tourStopId ?? 0, v]));
  const own = (v: (typeof prod.rider.venues)[number] | undefined) => ({
    notes: readJson<Record<string, string>>(v?.notes, {}),
    crewCalls: v?.crewCalls ? (() => { try { return cleanCrewCalls(readJson(v.crewCalls, [])); } catch { return null; } })() : null,
    updatedAt: v?.updatedAt ?? null,
    sentAt: v?.sentAt ?? null, sentVersion: v?.sentVersion ?? null, viewedAt: v?.viewedAt ?? null,
    ...(staff ? { link: v?.token ? hubUrl(`/rider/${v.token}`) : null } : {}),
    ...answers(v?.replies ?? []),
  });
  function answers(rows: Reply[]) {
    const latest = latestReplies(rows);
    const list = Object.values(latest);
    return { replies: latest, unread: list.filter(r => !r.seenAt).length, problems: list.filter(r => r.status === "problem").length };
  }
  if (prod.isTour) {
    return prod.tourStops.map(s => ({
      tourStopId: s.id, stopNumber: s.stopNumber, venueId: s.venue.id, venueName: s.venue.name, city: s.venue.city,
      startDate: s.startDate, advancingStatus: s.advancingStatus, ...own(byStop.get(s.id)),
    }));
  }
  return [{
    tourStopId: null, stopNumber: null, venueId: prod.venueId, venueName: prod.venueRef?.name ?? prod.venue ?? "The venue", city: prod.venueRef?.city ?? null,
    startDate: prod.startDate, advancingStatus: prod.advancingStatus, ...own(byStop.get(0)),
  }];
}
