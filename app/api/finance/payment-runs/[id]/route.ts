// One payment run (6 Dec 2026). GET: grouped by supplier, with each remittance ready to check.
// PATCH (draft only) { payOn?, note?, items? }: change it. DELETE (draft only): throw the draft away.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { canPayAlone } from "@/lib/approvalLimits";
import { toDate } from "@/lib/parse";
import { askToApproveRun, checkItems, loadRun, moveToNextWeek, unapproveRuns } from "@/lib/paymentRuns";
import { leftOutOf } from "@/lib/paymentRunCore";

type Ctx = { params: Promise<{ id: string }> };
const idOf = async (params: Ctx["params"]) => { const n = Number((await params).id); return Number.isInteger(n) && n > 0 ? n : 0; };

export async function GET(_: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const run = await loadRun(await idOf(params));
  return run ? NextResponse.json(run) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = await idOf(params);
  const run = id ? await prisma.paymentRun.findUnique({ where: { id }, select: { id: true, status: true, entityId: true, standing: true, leftOut: true, cutoffAt: true, items: { select: { invoiceId: true, amount: true } } } }) : null;
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (run.status !== "draft") return NextResponse.json({ error: "It's been paid, so it can't be changed" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const data: { payOn?: Date; note?: string | null } = {};
  let moved: { code: string | null; count: number } | null = null;
  if (b.payOn !== undefined) { const d = toDate(b.payOn); if (!d) return NextResponse.json({ error: "Pick the day you'll pay" }, { status: 400 }); data.payOn = d; }
  if (b.note !== undefined) data.note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
  if (Array.isArray(b.items)) {
    const raw = b.items as Record<string, unknown>[];
    const list = raw.map(i => ({ invoiceId: Number(i.invoiceId), amount: i.amount == null || i.amount === "" ? null : Number(i.amount) })).filter(i => Number.isInteger(i.invoiceId));
    // A weekly run can be emptied (it's kept for the Friday); a run Finance made needs something on it
    const checked = run.standing && !list.length ? { items: [] } : await checkItems(list, run.entityId, run.id);
    if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
    // Weekly run (18 Dec 2026): what Finance takes off isn't added back by the Hub; what they put back is
    const extra: { leftOut?: string } = {};
    let movedOff: { invoiceId: number; amount: number }[] = [];
    if (run.standing) {
      const now = new Set(checked.items.map(i => i.invoiceId));
      const off = run.items.map(i => i.invoiceId).filter(i => !now.has(i));
      extra.leftOut = JSON.stringify([...new Set([...leftOutOf(run.leftOut).filter(i => !now.has(i)), ...off])]);
      movedOff = run.items.filter(i => off.includes(i.invoiceId)).map(i => ({ invoiceId: i.invoiceId, amount: Number(i.amount) }));
    }
    await prisma.$transaction([
      prisma.paymentRunItem.deleteMany({ where: { runId: run.id } }),
      prisma.paymentRunItem.createMany({ data: checked.items.map(i => ({ ...i, runId: run.id })) }),
      prisma.paymentRun.update({ where: { id: run.id }, data: { ...data, ...extra } }),
    ]);
    // Taken off a weekly run: onto next week's (Toby, 18 Dec 2026)
    if (movedOff.length) moved = await moveToNextWeek(run, movedOff);
  } else {
    await prisma.paymentRun.update({ where: { id: run.id }, data });
  }
  // Who or what it pays, or when, changed: it needs approving again, unless the changer can pay alone (13 Dec 2026)
  if (Array.isArray(b.items) || data.payOn) {
    // A weekly run isn't approved just by being changed: it keeps filling until someone presses Approve
    if (!run.standing && await canPayAlone({ id: who.userId, role: who.admin ? "admin" : "member" })) await prisma.paymentRun.update({ where: { id: run.id }, data: { approvedById: who.userId, approvedAt: new Date() } });
    else if (await unapproveRuns({ runId: run.id })) await askToApproveRun(run.id, [who.userId]);
  }
  return NextResponse.json({ ...(await loadRun(run.id)), moved });
}

export async function DELETE(_: NextRequest, { params }: Ctx) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = await idOf(params);
  const run = id ? await prisma.paymentRun.findUnique({ where: { id }, select: { status: true, standing: true } }) : null;
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (run.standing && run.status === "draft") return NextResponse.json({ error: "Weekly runs stay for their Friday: take invoices off it instead. If it isn't paid, it clears itself after the pay day and what's on it moves to the next one." }, { status: 409 });
  if (run.status !== "draft") return NextResponse.json({ error: "It's been paid, so it can't be deleted: take the payments off the invoices instead" }, { status: 409 });
  await prisma.paymentRun.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
