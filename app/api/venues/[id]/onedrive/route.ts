// One venue's OneDrive folder (8 Dec 2026, OneDrive → Hub only): its link and when it last synced, the
// suggested folder, folders to pick from (?q=), and link / unlink / sync now. PSG staff only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { bestFolder } from "@/lib/venueOneDriveCore";
import { linkVenue, oneDriveConfigured, searchFolders, syncVenue } from "@/lib/venueOneDrive";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const who = await requireStaff();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const v = await prisma.venue.findUnique({ where: { id }, select: { id: true, name: true, aliases: true, oneDriveItemId: true, oneDrivePath: true, oneDriveUrl: true, oneDriveSyncedAt: true, oneDriveError: true } });
  if (!v) return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  const q = new URL(req.url).searchParams.get("q");
  if (q != null) return NextResponse.json({ folders: await searchFolders(q) });
  let suggestion = null;
  if (!v.oneDriveItemId) {
    const [folders, linked] = await Promise.all([
      prisma.venueFolder.findMany({ select: { itemId: true, name: true, path: true, depth: true } }),
      prisma.venue.findMany({ where: { oneDriveItemId: { not: null } }, select: { oneDriveItemId: true } }),
    ]);
    suggestion = bestFolder(v, folders, new Set(linked.map(l => l.oneDriveItemId!)))?.folder ?? null;
  }
  const folderCount = await prisma.venueFolder.count();
  return NextResponse.json({
    configured: oneDriveConfigured(), indexed: folderCount > 0,
    linked: v.oneDriveItemId ? { path: v.oneDrivePath, url: v.oneDriveUrl, syncedAt: v.oneDriveSyncedAt, error: v.oneDriveError } : null,
    suggestion,
  });
}

/** { action: "link", itemId } | { action: "unlink" } | { action: "sync" } */
export async function POST(req: NextRequest, { params }: Ctx) {
  const who = await requireStaff();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!(await prisma.venue.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { action?: string; itemId?: unknown };
  if (b.action === "link" || b.action === "unlink") {
    if (b.action === "link" && typeof b.itemId !== "string") return NextResponse.json({ error: "Pick a folder" }, { status: 400 });
    const r = await linkVenue(id, b.action === "link" ? (b.itemId as string) : null, who.userId);
    if ("error" in r) return NextResponse.json(r, { status: 400 });
    // Copy its files straight away when the Microsoft 365 app is set up (else the next background run does)
    if (b.action === "link" && oneDriveConfigured()) return NextResponse.json({ ok: true, sync: await syncVenue(id) });
    return NextResponse.json(r);
  }
  if (b.action === "sync") {
    if (!oneDriveConfigured()) return NextResponse.json({ error: "The Hub's Microsoft 365 app isn't set up" }, { status: 400 });
    const r = await syncVenue(id);
    return NextResponse.json(r, { status: "error" in r ? 502 : 200 });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
