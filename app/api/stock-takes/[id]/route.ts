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
import { approverNames, twsApproversFor } from "@/lib/twsMaterialsApprovers";
import { notify } from "@/lib/clientPortal";
import { workshopManagers } from "@/lib/workshopCalendar";

export const dynamic = "force-dynamic";

async function load(idRaw: string) {
  const u = await requirePoUser({ materials: true });
  if ("error" in u) return { error: u.error };
  const take = await prisma.stockTake.findUnique({ where: { id: parseInt(idRaw) || 0 }, select: TAKE_SELECT });
  if (!take) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (!(await canSeeCompanyRecord({ id: u.userId, role: u.role }, take.entityId))) return { error: NextResponse.json({ error: "This space isn't yours" }, { status: 403 }) };
  // TWS's named materials approvers (16 Dec 2026), when an admin has named them; else workshop managers and admins
  const named = await twsApproversFor(take.entityId);
  return { u, take, named, canApprove: named ? named.includes(u.userId) : await isWorkshopManager(u.userId, u.role, take.entityId) };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await load((await params).id);
  if ("error" in a) return a.error;
  await ensureCodes(a.take.entityId); // so every line can be scanned
  const lines = await takeLines(a.take.id);
  return NextResponse.json({ take: a.take, lines, summary: takeSummary(lines), canApprove: a.canApprove, checkers: a.named ? await approverNames(a.named) : null });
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
  // counting done: tell whoever checks and finishes it (16 Dec 2026)
  if (b.action === "send_for_check") {
    await prisma.stockTake.update({ where: { id: take.id }, data: { sentForCheckAt: new Date(), sentForCheckById: u.userId } });
    const to = (a.named ?? await workshopManagers(take.entityId)).filter(id => id !== u.userId);
    const e = await prisma.entity.findUnique({ where: { id: take.entityId }, select: { slug: true } });
    await notify(to, { kind: "tws_materials_check", title: `Stock take ${take.number}${take.section ? ` (${take.section})` : ""} is counted: check and finish it`, link: `/spaces/${e?.slug}/materials/stock-take/${take.id}` }).catch(() => null);
    return NextResponse.json({ ok: true });
  }
  if (!a.canApprove) return NextResponse.json({ error: a.named ? `Only ${await approverNames(a.named)} can finish or cancel a TWS stock take` : "Only workshop managers and admins can finish or cancel a stock take" }, { status: 403 });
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
