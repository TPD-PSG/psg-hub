// Venue documents from the SharePoint venue library (8 Dec 2026, OneDrive → Hub only): where it's up to,
// the suggested folder for each unlinked venue, confirming suggestions and the library link (admins). The
// background run is ./run.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { indexFolders, lastIndexed, libraryLink, linkVenue, oneDriveConfigured, setLibraryLink, suggestions, syncAllFrom } from "@/lib/venueOneDrive";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const who = await requireStaff();
  if ("error" in who) return who.error;
  const [link, indexed, folders, linked, failing] = await Promise.all([
    libraryLink(), lastIndexed(), prisma.venueFolder.count(),
    prisma.venue.count({ where: { oneDriveItemId: { not: null } } }),
    prisma.venue.findMany({ where: { oneDriveError: { not: null } }, select: { id: true, name: true, oneDriveError: true }, take: 20 }),
  ]);
  return NextResponse.json({ configured: oneDriveConfigured(), link, indexed, folders, linked, failing, canSetLink: who.role === "admin", suggestions: folders ? await suggestions() : [] });
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { action?: string; pairs?: unknown; after?: unknown };
  const who = await requireStaff();
  if ("error" in who) return who.error;
  if (b.action === "index") {
    if (!oneDriveConfigured()) return NextResponse.json({ error: "The Hub's Microsoft 365 app isn't set up" }, { status: 400 });
    try { return NextResponse.json(await indexFolders()); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 }); }
  }
  if (b.action === "syncAll") {
    // Sync now for every linked venue, a batch at a time: { after } is the last venue id done
    if (!oneDriveConfigured()) return NextResponse.json({ error: "The Hub's Microsoft 365 app isn't set up" }, { status: 400 });
    const after = Number.isInteger(b.after) ? (b.after as number) : 0;
    return NextResponse.json(await syncAllFrom(after));
  }
  if (b.action === "confirm") {
    // Confirm suggestions: [{ venueId, itemId }], up to 500 at a time
    if (!Array.isArray(b.pairs) || b.pairs.length > 500) return NextResponse.json({ error: "Send the venues and folders to link" }, { status: 400 });
    let linked = 0; const errors: string[] = [];
    for (const p of b.pairs as { venueId?: unknown; itemId?: unknown }[]) {
      if (!Number.isInteger(p?.venueId) || typeof p?.itemId !== "string") continue;
      const r = await linkVenue(p.venueId as number, p.itemId, who.userId);
      if ("error" in r) errors.push(r.error ?? "Couldn't link"); else linked++;
    }
    return NextResponse.json({ linked, errors });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

/** The library's link (admins): { link } */
export async function PATCH(req: NextRequest) {
  const who = await requireStaff();
  if ("error" in who) return who.error;
  if (who.role !== "admin") return NextResponse.json({ error: "Only an admin can change the venue library" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { link?: unknown };
  const r = await setLibraryLink(String(b.link ?? ""));
  if ("error" in r) return NextResponse.json(r, { status: 400 });
  // A new library: the old folder list no longer applies
  await prisma.venueFolder.deleteMany({});
  await prisma.setting.deleteMany({ where: { key: "venue-onedrive-indexed" } });
  return NextResponse.json({ ok: true });
}
