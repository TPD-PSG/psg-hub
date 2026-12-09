// Phone apps stage 4 (9 Dec 2026): on a show's Crew tab, who can see the show in the PSG Hub app, and which
// venue documents they see. Give access / Not this time / take away, or add someone by hand.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { pmAccessView, setShowAccess } from "@/lib/showCrew";

export const dynamic = "force-dynamic";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await requireProductionAccess(id, "crew");
  if ("error" in a) return a.error;
  const v = await pmAccessView(Number(id));
  return v ? NextResponse.json(v) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await requireProductionAccess(id, "crew");
  if ("error" in a) return a.error;
  if (a.role !== "admin" && a.role !== "member") return NextResponse.json({ error: "Only office staff can change this" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const pid = Number(id);
  // A venue document crew can (or can't) see on this show
  if (b.venueDocId != null) {
    const docId = Number(b.venueDocId);
    const p = await prisma.production.findUnique({ where: { id: pid }, select: { venueId: true, tourStops: { select: { venueId: true } } } });
    const doc = Number.isInteger(docId) ? await prisma.venueDocument.findUnique({ where: { id: docId }, select: { venueId: true } }) : null;
    if (!p || !doc || ![p.venueId, ...p.tourStops.map(s => s.venueId)].includes(doc.venueId)) return NextResponse.json({ error: "Not one of this show's venue documents" }, { status: 400 });
    if (b.chosen) await prisma.showCrewVenueDoc.upsert({ where: { productionId_venueDocumentId: { productionId: pid, venueDocumentId: docId } }, create: { productionId: pid, venueDocumentId: docId }, update: {} });
    else await prisma.showCrewVenueDoc.deleteMany({ where: { productionId: pid, venueDocumentId: docId } });
    return NextResponse.json({ ok: true });
  }
  const crewId = Number(b.crewId);
  if (!Number.isInteger(crewId) || !["given", "denied", "removed"].includes(b.status)) return NextResponse.json({ error: "Say who, and give access, not this time or take it away" }, { status: 400 });
  const r = await setShowAccess(pid, crewId, b.status, a.userId, !!b.byHand);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
