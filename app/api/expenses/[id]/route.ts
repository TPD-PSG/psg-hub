import { NextRequest, NextResponse } from "next/server";
import { closedBlock } from "@/lib/financeLock";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { money, toDate } from "@/lib/parse";
import { financeLevel } from "@/lib/permissions";
import { bookOfProduction, categoryNominals, checkNominal } from "@/lib/nominalCodes";
import { loadRules } from "@/lib/approvalLimits";
import { approvalOutcome, money as moneyText } from "@/lib/approvalLimitsCore";

// Admins and Finance (not view only) handle everyone's claims: approve, mark paid, edit, delete (6 Dec 2026)
const handles = (u: { role?: string; permissions?: string | null }) => financeLevel(u.role, u.permissions) === "full";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const handler = handles(session.user as { role?: string; permissions?: string | null });
  const userId = Number((session.user as { id?: string }).id);
  const { id } = await params;

  const existing = await prisma.productionExpense.findUnique({ where: { id: Number(id) } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Everyone else can only edit their own pending claims, and can't approve or pay them
  if (!handler && (existing.submittedByUserId !== userId || existing.status !== "pending")) {
    return NextResponse.json({ error: "Only Finance can change someone else's claim, or one that's been approved" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { description: "The description can't be blank" });
  if (blank) return blank;

  // Nominal code (7 Dec 2026): blank = the category's default. A category change moves a code that was
  // the old category's default to the new one's; a code someone picked stays.
  // TWS is its own Sage company (13 Dec 2026): a TWS show's expenses use TWS's list
  const book = await bookOfProduction(body.productionId !== undefined ? (body.productionId ? Number(body.productionId) : null) : existing.productionId);
  const defaults = await categoryNominals(book);
  const category: string = body.category ?? existing.category;
  let nominalCode: string | null | undefined;
  if (body.nominalCode !== undefined) {
    const c = await checkNominal(body.nominalCode, existing.nominalCode, book);
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    nominalCode = c.code ?? defaults[category] ?? null;
  } else if (category !== existing.category && (!existing.nominalCode || existing.nominalCode === defaults[existing.category])) {
    nominalCode = defaults[category] ?? null;
  }
  // Once it's gone to Sage, its code, amounts and paid state are fixed there
  if (existing.sageExportId) {
    const moved = (nominalCode !== undefined && nominalCode !== existing.nominalCode)
      || (body.netAmount !== undefined && (money(body.netAmount) ?? 0) !== existing.netAmount)
      || (body.vatAmount !== undefined && (money(body.vatAmount) ?? 0) !== existing.vatAmount)
      || (handler && body.status !== undefined && body.status !== existing.status);
    if (moved) return NextResponse.json({ error: "It's gone to Sage, so its code, amounts and status can't change here: put that Sage export back first" }, { status: 409 });
  }
  const status: string | undefined = handler ? body.status ?? undefined : undefined;
  // Closed books (round 5 audit, 13 Dec 2026): amounts, date or paid state in the closed period, admins only
  const newDate = body.date ? toDate(body.date) : null;
  const moneyMoves = (body.netAmount !== undefined && (money(body.netAmount) ?? 0) !== existing.netAmount)
    || (body.vatAmount !== undefined && (money(body.vatAmount) ?? 0) !== existing.vatAmount)
    || (status !== undefined && status !== existing.status) || !!newDate || body.date === "";
  if (moneyMoves) {
    const lock = await closedBlock([existing.date ?? existing.createdAt, existing.paidAt, newDate], (session.user as { role?: string }).role === "admin");
    if (lock.error) return lock.error;
  }
  // Your own claim (13 Dec 2026, round 5 audit): someone else approves and pays it, unless you can pay alone;
  // anyone else's within your approval limit
  if (status && (status === "approved" || status === "paid") && status !== existing.status) {
    const role = (session.user as { role?: string }).role ?? "";
    const total = (body.netAmount !== undefined ? money(body.netAmount) ?? 0 : existing.netAmount) + (body.vatAmount !== undefined ? money(body.vatAmount) ?? 0 : existing.vatAmount);
    const out = approvalOutcome(await loadRules(), { id: userId, role }, total, { madeBy: existing.submittedByUserId, what: "this claim" });
    if (out.result === "refused") return NextResponse.json({ error: out.error }, { status: 403 });
    if (out.result === "ok") return NextResponse.json({ error: `${moneyText(total)} is over your approval limit of ${moneyText(out.limit)}: ask someone whose limit covers it` }, { status: 403 });
  }
  // Marked paid now: it goes to Sage as a bank payment. Taken off paid: it doesn't.
  const paidAt = status === "paid" && existing.status !== "paid" ? new Date() : status && status !== "paid" ? null : undefined;
  const expense = await prisma.productionExpense.update({
    where: { id: Number(id) },
    data: {
      production: body.production ?? undefined,
      productionId: body.productionId !== undefined ? (body.productionId ? Number(body.productionId) : null) : undefined,
      category: body.category ?? undefined,
      nominalCode,
      paidAt,
      description: body.description ?? undefined,
      supplier: body.supplier ?? undefined,
      netAmount: body.netAmount !== undefined ? (money(body.netAmount) ?? 0) : undefined,
      vatAmount: body.vatAmount !== undefined ? (money(body.vatAmount) ?? 0) : undefined,
      date: body.date ? toDate(body.date) : body.date === "" ? null : undefined,
      paymentMethod: body.paymentMethod ?? undefined,
      status,
      reference: body.reference ?? undefined,
      notes: body.notes ?? undefined,
      invoicedToClient: body.invoicedToClient !== undefined ? Boolean(body.invoicedToClient) : undefined,
    },
    include: {
      productionLink: { select: { id: true, name: true } },
      submittedByUser: { select: { id: true, name: true, avatarUrl: true } },
    },
  });
  return NextResponse.json(expense);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = Number((session.user as { id?: string }).id);
  const { id } = await params;

  if (!handles(session.user as { role?: string; permissions?: string | null })) {
    const existing = await prisma.productionExpense.findUnique({ where: { id: Number(id) } });
    if (!existing || existing.submittedByUserId !== userId || existing.status !== "pending") {
      return NextResponse.json({ error: "Only Finance can change someone else's claim, or one that's been approved" }, { status: 403 });
    }
  }

  // Gone to Sage, or in the closed books (round 5 audit): kept, so the Hub and Sage agree
  const e = await prisma.productionExpense.findUnique({ where: { id: Number(id) }, select: { sageExportId: true, date: true, createdAt: true, paidAt: true } });
  if (!e) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (e.sageExportId) return NextResponse.json({ error: "It's gone to Sage, so it can't be deleted here: reject it instead, and put it right in Sage" }, { status: 409 });
  const lock = await closedBlock([e.date ?? e.createdAt, e.paidAt], (session.user as { role?: string }).role === "admin");
  if (lock.error) return lock.error;
  await prisma.productionExpense.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
