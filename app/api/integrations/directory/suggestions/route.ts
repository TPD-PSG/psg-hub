// Venue directory part 3: an app's own changes decided since a time, so it can tell the person who sent them.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bad, directoryGuard } from "@/lib/venueDirectoryApi";

export const dynamic = "force-dynamic";

// GET ?decidedSince=<ISO>: { serverTime, suggestions: [{ id, status, venueId, note, decidedAt }] }
export async function GET(req: NextRequest) {
  const g = directoryGuard(req);
  if ("response" in g) return g.response;
  const raw = req.nextUrl.searchParams.get("decidedSince");
  const since = raw ? new Date(raw) : null;
  if (since && isNaN(since.getTime())) return bad("decidedSince must be an ISO 8601 date-time");
  const serverTime = new Date();
  const rows = await prisma.venueSuggestion.findMany({
    where: { app: g.app, status: { in: ["approved", "rejected"] }, ...(since ? { reviewedAt: { gte: since } } : {}) },
    select: { id: true, status: true, venueId: true, note: true, reviewedAt: true },
    orderBy: { id: "asc" }, take: 500,
  });
  return NextResponse.json({
    serverTime: serverTime.toISOString(),
    suggestions: rows.map(s => ({ id: s.id, status: s.status, venueId: s.venueId, note: s.note, decidedAt: s.reviewedAt?.toISOString() ?? null })),
  });
}
