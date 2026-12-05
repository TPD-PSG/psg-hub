// A new match from the feeds (directors and BD): Watch makes it a tender in Watching (with its
// notice link, buyer, value and closing date); Dismiss hides it for good.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { tenderViewer } from "@/lib/tenders";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  if (!v.full) return NextResponse.json({ error: "Directors and BD look after new matches" }, { status: 403 });
  const m = await prisma.tenderMatch.findUnique({ where: { id: Number((await params).id) || 0 } });
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (m.status !== "new") return NextResponse.json({ error: m.status === "watched" ? "Already on the board" : "Already dismissed" }, { status: 409 });
  const { action } = await req.json().catch(() => ({}));
  if (action === "dismiss") {
    await prisma.tenderMatch.updateMany({ where: { id: m.id, status: "new" }, data: { status: "dismissed", decidedById: v.userId } });
    return NextResponse.json({ ok: true });
  }
  if (action !== "watch") return NextResponse.json({ error: "Watch or dismiss?" }, { status: 400 });
  // Round 4 audit: claim it first, so two people (or a retry) can't put it on the board twice
  const { count } = await prisma.tenderMatch.updateMany({ where: { id: m.id, status: "new" }, data: { status: "watched", decidedById: v.userId } });
  if (!count) return NextResponse.json({ error: "Already on the board" }, { status: 409 });
  const t = await prisma.tender.create({
    data: {
      title: m.title, buyer: m.buyer, source: m.source, noticeUrl: m.noticeUrl, value: m.value, closesAt: m.closesAt, cpv: m.cpv,
      summary: m.description, stage: "watching", leadId: v.userId, createdById: v.userId,
    },
  });
  await prisma.tenderMatch.update({ where: { id: m.id }, data: { status: "watched", tenderId: t.id, decidedById: v.userId } });
  return NextResponse.json({ id: t.id }, { status: 201 });
}
