// One stock take (8 Dec 2026). GET: the count sheet. POST { action: "count", lineId, counted, note }
// records a count (any PSG staff); { action: "finish", lineIds } changes the chosen levels and closes it,
// and { action: "cancel" } closes it with nothing changed (workshop managers and admins).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePoUser } from "@/lib/purchaseOrders";
import { canSeeCompanyRecord } from "@/lib/spaces";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { TAKE_SELECT, takeLines, recordCount, finishTake } from "@/lib/stockTake";
import { readCount, takeSummary } from "@/lib/stockTakeCore";
import { ensureCodes } from "@/lib/stockCodes";

export const dynamic = "force-dynamic";

async function load(idRaw: string) {
  const u = await requirePoUser({ materials: true });
  if ("error" in u) return { error: u.error };
  const take = await prisma.stockTake.findUnique({ where: { id: parseInt(idRaw) || 0 }, select: TAKE_SELECT });
  if (!take) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (!(await canSeeCompanyRecord({ id: u.userId, role: u.role }, take.entityId))) return { error: NextResponse.json({ error: "This space isn't yours" }, { status: 403 }) };
  return { u, take, canApprove: await isWorkshopManager(u.userId, u.role, take.entityId) };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await load((await params).id);
  if ("error" in a) return a.error;
  await ensureCodes(a.take.entityId); // so every line can be scanned
  const lines = await takeLines(a.take.id);
  return NextResponse.json({ take: a.take, lines, summary: takeSummary(lines), canApprove: a.canApprove });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await load((await params).id);
  if ("error" in a) return a.error;
  const { u, take } = a;
  if (take.status !== "counting") return NextResponse.json({ error: "This stock take is finished" }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  if (b.action === "count") {
    const lineId = Number(b.lineId);
    if (!(await prisma.stockTakeLine.count({ where: { id: lineId, takeId: take.id } }))) return NextResponse.json({ error: "That item isn't on this stock take" }, { status: 400 });
    const c = readCount(b.counted);
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 200) : null;
    await recordCount(lineId, c.counted, note, u.userId);
    const lines = await takeLines(take.id);
    return NextResponse.json({ line: lines.find(l => l.id === lineId), summary: takeSummary(lines) });
  }
  if (!a.canApprove) return NextResponse.json({ error: "Only workshop managers and admins can finish or cancel a stock take" }, { status: 403 });
  if (b.action === "finish") {
    const ids = Array.isArray(b.lineIds) ? b.lineIds.map(Number).filter(Number.isInteger) : [];
    const done = await finishTake(take, ids, u.userId);
    return NextResponse.json({ ok: true, ...done });
  }
  if (b.action === "cancel") {
    await prisma.stockTake.update({ where: { id: take.id }, data: { status: "cancelled", finishedById: u.userId, finishedAt: new Date(), applied: 0 } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Count, finish or cancel" }, { status: 400 });
}
