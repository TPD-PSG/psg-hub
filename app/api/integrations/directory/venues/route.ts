// Venue directory part 3: the one venue link for every app. Contract: docs/VENUE_DIRECTORY_API.md.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readJson, InputError } from "@/lib/night-run-sync";
import { bad, directoryGuard, parseBy, parseChanges, seenBy, submitChange, venueOut, VENUE_OUT, withFiles } from "@/lib/venueDirectoryApi";

export const dynamic = "force-dynamic";

// GET ?updatedSince=<ISO>: venues changed at or after then (all if omitted), plus `ids`, every venue id,
// so an app can tell when one has gone.
export async function GET(req: NextRequest) {
  const g = directoryGuard(req);
  if ("response" in g) return g.response;
  const raw = req.nextUrl.searchParams.get("updatedSince");
  let since: Date | null = null;
  if (raw) {
    since = new Date(raw);
    if (isNaN(since.getTime())) return bad("updatedSince must be an ISO 8601 date-time");
  }
  const serverTime = new Date(); // taken first, so anything changed during the query comes next time
  const changed = since ? { OR: [
    { updatedAt: { gte: since } }, { dropOff: { updatedAt: { gte: since } } },
    { detail: { updatedAt: { gte: since } } }, { dressingRooms: { some: { updatedAt: { gte: since } } } },
  ] } : undefined;
  const [venues, all] = await Promise.all([
    prisma.venue.findMany({ where: { AND: [seenBy(g.app), changed ?? {}] }, select: VENUE_OUT, orderBy: { id: "asc" } }),
    prisma.venue.findMany({ where: seenBy(g.app), select: { id: true }, orderBy: { id: "asc" } }),
  ]);
  const files = await withFiles(venues.map(v => v.id));
  return NextResponse.json({
    serverTime: serverTime.toISOString(),
    ids: all.map(v => v.id),
    venues: venues.map(v => venueOut(v as never, files.has(v.id))),
  });
}

// POST { changes, by, direct }: a new venue. direct = added by PSG staff in the app (goes straight in);
// otherwise it waits for PSG staff to approve. 201 { status: "applied"|"pending", suggestionId, venueId }.
export async function POST(req: NextRequest) {
  const g = directoryGuard(req);
  if ("response" in g) return g.response;
  const json = await readJson(req);
  if (!json.ok) return bad("Body must be a JSON object");
  try {
    const changes = parseChanges(json.body.changes, { newVenue: true, app: g.app });
    const by = parseBy(json.body.by);
    const r = await submitChange(g.app, null, changes, by, json.body.direct === true);
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof InputError) return bad(e.message);
    throw e;
  }
}
