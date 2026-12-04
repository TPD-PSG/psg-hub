// Bid-writing time on a tender (Toby, 4 Dec 2026): hours per person per day, to show what bidding
// really costs. Anyone on the bid logs their own; directors and BD can log for someone else and
// remove any entry. The person's cost rate is copied on, so a later rate change doesn't rewrite it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { tenderDetail, tenderFor, tenderViewer } from "@/lib/tenders";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  const found = await tenderFor(v, (await params).id);
  if ("error" in found) return found.error;
  const b = await req.json().catch(() => ({}));
  const hours = Number(b.hours);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24 || Math.round(hours * 4) !== hours * 4) return NextResponse.json({ error: "Hours in quarters, e.g. 0.25, 1.5, 3" }, { status: 400 });
  if (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return NextResponse.json({ error: "Which day?" }, { status: 400 });
  const userId = b.userId && Number(b.userId) !== v.userId ? Number(b.userId) : v.userId;
  if (userId !== v.userId && !v.full) return NextResponse.json({ error: "You can only log your own time" }, { status: 403 });
  const user = await prisma.user.findFirst({ where: { id: userId, role: { in: ["admin", "member"] } }, select: { costDayRate: true } });
  if (!user) return NextResponse.json({ error: "Pick a PSG staff member" }, { status: 400 });
  await prisma.tenderTime.create({
    data: { tenderId: found.tender.id, userId, date: new Date(`${b.date}T12:00:00Z`), hours, dayRate: user.costDayRate, note: typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 300) : null },
  });
  return NextResponse.json(await tenderDetail(v, found.tender.id), { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  const found = await tenderFor(v, (await params).id);
  if ("error" in found) return found.error;
  const entryId = Number(req.nextUrl.searchParams.get("entry"));
  const e = await prisma.tenderTime.findFirst({ where: { id: entryId, tenderId: found.tender.id }, select: { id: true, userId: true } });
  if (!e) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (e.userId !== v.userId && !v.full) return NextResponse.json({ error: "You can only remove your own time" }, { status: 403 });
  await prisma.tenderTime.delete({ where: { id: e.id } });
  return NextResponse.json(await tenderDetail(v, found.tender.id));
}
