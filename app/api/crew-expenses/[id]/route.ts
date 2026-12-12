// One crew expense (stage 2, 6 Dec 2026). PATCH approves, queries (with a question crew see) or
// rejects it (with the reason), or corrects its job number or shift. DELETE removes one staff added.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { removeFile } from "@/lib/storage";
import { readFlexNumber, readPostcode, STATUSES, type ExpenseStatus } from "@/lib/crewExpensesCore";
import { requireExpenseWriter, expenseView, loadExpense } from "@/lib/crewExpenseStaff";
import { loadRules } from "@/lib/approvalLimits";
import { approvalOutcome, money } from "@/lib/approvalLimitsCore";

const idOf = async (params: Promise<{ id: string }>) => { const id = Number((await params).id); return Number.isInteger(id) ? id : null; };

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await requireExpenseWriter();
  if ("error" in c) return c.error;
  const id = await idOf(params);
  const e = id ? await prisma.crewExpense.findUnique({ where: { id }, select: { id: true, status: true, hireCostId: true, salesInvoiceId: true, amount: true, addedById: true } }) : null;
  if (!e) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (e.hireCostId || e.salesInvoiceId) return NextResponse.json({ error: "It's on the client's bill already, so it can't be changed here" }, { status: 409 });
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if ("status" in b) {
    const s = b.status as ExpenseStatus;
    if (!STATUSES.includes(s) || s === "submitted") return NextResponse.json({ error: "Approve, query or reject it" }, { status: 400 });
    const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
    if ((s === "queried" || s === "rejected") && !note) return NextResponse.json({ error: s === "queried" ? "What's the question? Crew see it." : "Say why, so crew know" }, { status: 400 });
    // 13 Dec 2026 (round 5 audit): view-only Finance changes nothing; approving keeps to the approval limits
    // (Crewing staff with no limit of their own use the budget-owner limit) and never what you added yourself
    if (c.viewOnly) return NextResponse.json({ error: "You have view-only access to Finance" }, { status: 403 });
    if (s === "approved") {
      const out = approvalOutcome(await loadRules(), { id: c.userId, role: c.role }, e.amount, { madeBy: e.addedById, asOwner: !c.finance, what: "this expense" });
      if (out.result === "refused") return NextResponse.json({ error: out.error }, { status: 403 });
      if (out.result === "ok") return NextResponse.json({ error: `${money(e.amount)} is over your approval limit of ${money(out.limit)}: ask someone whose limit covers it` }, { status: 403 });
    }
    Object.assign(data, { status: s, checkNote: s === "approved" ? null : note, checkedById: c.userId, checkedAt: new Date() });
  }
  if ("flexNumber" in b) { const fx = readFlexNumber(b.flexNumber); if ("error" in fx) return NextResponse.json({ error: fx.error }, { status: 400 }); data.flexNumber = fx.value; }
  if ("shift" in b) data.shift = typeof b.shift === "string" && b.shift.trim() ? b.shift.trim().slice(0, 80) : null;
  // Postcodes for each end of a mileage claim (11 Dec 2026), when it isn't their home or the venue
  for (const k of ["fromPostcode", "toPostcode"] as const) {
    if (!(k in b)) continue;
    const pc = readPostcode(b[k]);
    if (pc === null) return NextResponse.json({ error: `"${String(b[k]).slice(0, 12)}" isn't a postcode: put it like SW19 or SW19 1AA` }, { status: 400 });
    data[k] = pc || null;
  }
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  await prisma.crewExpense.update({ where: { id: e.id }, data });
  return NextResponse.json(expenseView((await loadExpense(e.id))!));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await requireExpenseWriter();
  if ("error" in c) return c.error;
  const id = await idOf(params);
  const e = id ? await prisma.crewExpense.findUnique({ where: { id }, select: { id: true, source: true, receiptKey: true, hireCostId: true, salesInvoiceId: true } }) : null;
  if (!e) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (e.hireCostId || e.salesInvoiceId) return NextResponse.json({ error: "It's on the client's bill already, so it can't be removed" }, { status: 409 });
  if (e.source === "crew") return NextResponse.json({ error: "Crew's own claims are rejected, not removed, so they can see why" }, { status: 409 });
  await prisma.crewExpense.delete({ where: { id: e.id } });
  await removeFile(e.receiptKey).catch(() => null);
  return NextResponse.json({ ok: true });
}
