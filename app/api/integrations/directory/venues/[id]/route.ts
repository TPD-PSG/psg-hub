// Venue directory part 3: one venue, and changes to it from an app. Contract: docs/VENUE_DIRECTORY_API.md.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readJson, InputError } from "@/lib/night-run-sync";
import { bad, directoryGuard, parseBy, parseChanges, seenBy, submitChange, venueOut, VENUE_OUT, withFiles } from "@/lib/venueDirectoryApi";

export const dynamic = "force-dynamic";

const venueIdOf = async (params: Promise<{ id: string }>) => {
  const { id } = await params;
  return /^\d{1,9}$/.test(id) ? Number(id) : null;
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = directoryGuard(req);
  if ("response" in g) return g.response;
  const id = await venueIdOf(params);
  const v = id ? await prisma.venue.findFirst({ where: { id, ...seenBy(g.app) }, select: VENUE_OUT }) : null;
  if (!v) return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  return NextResponse.json(venueOut(v as never, (await withFiles([v.id])).has(v.id)));
}

// PATCH { changes, by, direct }: only what's sent changes; null clears a field; rooms replace the list.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = directoryGuard(req);
  if ("response" in g) return g.response;
  const id = await venueIdOf(params);
  if (!id || !(await prisma.venue.findFirst({ where: { id, ...seenBy(g.app) }, select: { id: true } }))) return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  const json = await readJson(req);
  if (!json.ok) return bad("Body must be a JSON object");
  try {
    const changes = parseChanges(json.body.changes, { newVenue: false, app: g.app });
    const by = parseBy(json.body.by);
    return NextResponse.json(await submitChange(g.app, id, changes, by, json.body.direct === true));
  } catch (e) {
    if (e instanceof InputError) return bad(e.message);
    throw e;
  }
}
