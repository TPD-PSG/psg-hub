// Venue directory part 3: an app checks what happened to a change it sent (its own only).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { directoryGuard } from "@/lib/venueDirectoryApi";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = directoryGuard(req);
  if ("response" in g) return g.response;
  const { id } = await params;
  const s = /^\d{1,9}$/.test(id) ? await prisma.venueSuggestion.findUnique({ where: { id: Number(id) }, select: { id: true, app: true, status: true, venueId: true, note: true, reviewedAt: true } }) : null;
  if (!s || s.app !== g.app) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ id: s.id, status: s.status, venueId: s.venueId, note: s.note, decidedAt: s.reviewedAt?.toISOString() ?? null });
}
