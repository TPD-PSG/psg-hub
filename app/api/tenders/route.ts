// Tenders and bids: the board (GET) and adding a tender by hand (POST, directors and BD only).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { listTenders, outOfDateCount, setMembers, tenderFields, tenderViewer } from "@/lib/tenders";
import { feedSettings, feedStatus, feedsRunning, newMatches } from "@/lib/tenderFeeds";

export async function GET() {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  const [tenders, outOfDate, staff, feeds] = await Promise.all([
    listTenders(v),
    v.full ? outOfDateCount() : Promise.resolve(null),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // New matches from the feeds: directors and BD only
    v.full ? Promise.all([newMatches(), feedStatus(), feedSettings()]).then(([matches, status, settings]) => ({ matches, status, settings, running: feedsRunning() })) : Promise.resolve(null),
  ]);
  return NextResponse.json({ tenders, outOfDate, full: v.full, me: v.userId, staff, feeds });
}

export async function POST(req: Request) {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  if (!v.full) return NextResponse.json({ error: "Directors and BD add tenders" }, { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Send the tender's details" }, { status: 400 });
  const f = await tenderFields(b, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  // Whoever adds it leads it unless they pick someone
  const t = await prisma.tender.create({ data: { ...f.data, leadId: (f.data.leadId as number | null | undefined) ?? v.userId, title: f.data.title as string, createdById: v.userId } });
  if ("memberIds" in b) {
    const err = await setMembers(t.id, b.memberIds);
    if (err) { await prisma.tender.delete({ where: { id: t.id } }); return NextResponse.json({ error: err }, { status: 400 }); }
  }
  return NextResponse.json({ id: t.id }, { status: 201 });
}
