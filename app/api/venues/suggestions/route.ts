// Venue directory part 3: Venues › Suggestions. Changes to the directory sent from x-over, Night Run and
// Stagecycle by people who aren't PSG staff, waiting for PSG staff (one queue in the Hub, Toby 6 Dec).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { isStaffRole } from "@/lib/spaceStaffPage";
import { APPS, describeChanges, readChanges, type AppKey } from "@/lib/venueDirectoryApi";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isStaffRole((session.user as { role?: string }).role)) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const [pending, recent] = await Promise.all([
    prisma.venueSuggestion.findMany({ where: { status: "pending" }, orderBy: { id: "asc" }, take: 200, include: { venue: { select: { name: true } } } }),
    prisma.venueSuggestion.findMany({ where: { status: { not: "pending" } }, orderBy: { id: "desc" }, take: 30, include: { venue: { select: { name: true } }, reviewedBy: { select: { name: true } } } }),
  ]);
  const row = async (s: (typeof recent)[number] | (typeof pending)[number], withLines: boolean) => {
    const changes = readChanges(s.changes);
    return {
      id: s.id, status: s.status, venueId: s.venueId,
      venue: s.venue?.name ?? (changes.venue?.name ? String(changes.venue.name) : "New venue"),
      isNew: !s.venueId,
      app: APPS[s.app as AppKey]?.label ?? s.app,
      by: s.byName, byEmail: s.byEmail, company: s.byCompany,
      at: s.createdAt.toISOString(), decidedAt: s.reviewedAt?.toISOString() ?? null,
      decidedBy: "reviewedBy" in s ? s.reviewedBy?.name ?? null : null, note: s.note,
      lines: withLines ? await describeChanges(s.venueId, changes) : [],
    };
  };
  return NextResponse.json({
    pending: await Promise.all(pending.map(s => row(s, true))),
    recent: await Promise.all(recent.map(s => row(s, false))),
  });
}
