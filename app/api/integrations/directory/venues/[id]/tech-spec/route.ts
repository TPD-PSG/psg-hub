// Venue directory part 3: a venue's tech spec file, for an app to pass on.
import { NextRequest, NextResponse } from "next/server";
import { fileHeaders } from "@/lib/fileHeaders";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { directoryGuard, seenBy } from "@/lib/venueDirectoryApi";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = directoryGuard(req);
  if ("response" in g) return g.response;
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) return NextResponse.json({ error: "No file" }, { status: 404 });
  const venue = await prisma.venue.findFirst({ where: { id: Number(id), ...seenBy(g.app) }, select: { techSpecFile: true, techSpecFileKey: true, techSpecName: true, techSpecMime: true } });
  const buffer = venue ? await loadFile(venue.techSpecFileKey, venue.techSpecFile) : null;
  if (!venue || !buffer) return NextResponse.json({ error: "No file" }, { status: 404 });
  return new NextResponse(buffer, {
    headers: fileHeaders(venue.techSpecMime, venue.techSpecName ?? "tech-spec", { "Cache-Control": "private, no-store" }, { download: true }),
  });
}
