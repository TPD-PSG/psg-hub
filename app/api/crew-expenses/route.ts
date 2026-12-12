// Crew expenses for Crewing and Finance (stage 2, 6 Dec 2026). GET lists claims grouped by job
// number (?show=waiting|queried|approved|rejected|all, ?q= crew, job or number). POST adds one for a
// crew member (from their invoice, say): staff checking it themselves, so it's approved as added.
import { loadRules } from "@/lib/approvalLimits";
import { approvalOutcome } from "@/lib/approvalLimitsCore";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { expenseRates } from "@/lib/crewExpenses";
import { readClaim, readReceipt, needsReceipt, readFlexNumber } from "@/lib/crewExpensesCore";
import { requireExpenseWriter, requireExpenseChecker, EXPENSE_INCLUDE, expenseView, groupByProject, loadExpense } from "@/lib/crewExpenseStaff";

const SHOW: Record<string, string[] | null> = { waiting: ["submitted"], queried: ["queried"], approved: ["approved"], rejected: ["rejected"], all: null };

export async function GET(req: Request) {
  const c = await requireExpenseChecker();
  if ("error" in c) return c.error;
  const url = new URL(req.url);
  const show = url.searchParams.get("show") ?? "waiting";
  if (!(show in SHOW)) return NextResponse.json({ error: "Show waiting, queried, approved, rejected or all" }, { status: 400 });
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 80);
  const rows = await prisma.crewExpense.findMany({
    where: SHOW[show] ? { status: { in: SHOW[show]! } } : {},
    include: EXPENSE_INCLUDE, orderBy: [{ createdAt: "desc" }], take: 1000,
  });
  const rates = await expenseRates();
  let list = rows.map(expenseView);
  if (q) list = list.filter(e => [e.crew, e.project, e.for, e.description, e.shift].some(v => v?.toLowerCase().includes(q)));
  const counts = Object.fromEntries((await prisma.crewExpense.groupBy({ by: ["status"], _count: { _all: true } })).map(g => [g.status, g._count._all]));
  return NextResponse.json({ groups: groupByProject(list, rates.rechargePct), rates, canEditRates: c.role === "admin", counts });
}

export async function POST(req: Request) {
  const c = await requireExpenseWriter();
  if ("error" in c) return c.error;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Nothing came through" }, { status: 400 });
  const crew = Number.isInteger(Number(b.crewId)) ? await prisma.crew.findUnique({ where: { id: Number(b.crewId) }, select: { id: true } }) : null;
  if (!crew) return NextResponse.json({ error: "Choose who it's for" }, { status: 400 });
  // Their booking, if they were booked through the Hub; else the job number (and the show) typed in
  let offer: { id: number; job: { productionId: number | null; hireId: number | null } } | null = null;
  if (b.offerId != null && b.offerId !== "") {
    offer = await prisma.crewOffer.findFirst({ where: { id: Number(b.offerId), crewId: crew.id, status: "booked" }, select: { id: true, job: { select: { productionId: true, hireId: true } } } });
    if (!offer) return NextResponse.json({ error: "That isn't one of their bookings" }, { status: 400 });
  }
  const fx = readFlexNumber(b.flexNumber);
  if ("error" in fx) return NextResponse.json({ error: fx.error }, { status: 400 });
  let productionId: number | null = offer?.job.productionId ?? null;
  if (!offer && b.productionId != null && b.productionId !== "") {
    const p = await prisma.production.findUnique({ where: { id: Number(b.productionId) }, select: { id: true } });
    if (!p) return NextResponse.json({ error: "No such show" }, { status: 400 });
    productionId = p.id;
  }
  // A crew job or hire picked from the list (12 Dec 2026): the claim belongs to it, so it can go on its bill
  let hireId: number | null = offer?.job.hireId ?? null;
  if (!offer && b.hireId != null && b.hireId !== "") {
    const h = await prisma.rentalHire.findUnique({ where: { id: Number(b.hireId) || 0 }, select: { id: true, productionId: true } });
    if (!h) return NextResponse.json({ error: "No such job" }, { status: 400 });
    hireId = h.id;
    productionId = productionId ?? h.productionId;
  }
  if (!offer && !fx.value && !productionId && !hireId) return NextResponse.json({ error: "Pick their booking or the job, or give the job number" }, { status: 400 });
  const { mileRate } = await expenseRates();
  const claim = readClaim(b, mileRate);
  if ("error" in claim) return NextResponse.json({ error: claim.error }, { status: 400 });
  const r = readReceipt(b.receipt);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (needsReceipt(claim.data.kind) && !r.file) return NextResponse.json({ error: "Add a photo or PDF of the receipt" }, { status: 400 });
  const saved = r.file ? await saveFile("crew-expenses", r.file.name, r.file.buffer, r.file.mime) : null;
  const source = b.source === "invoice" ? "invoice" : "staff";
  const out = approvalOutcome(await loadRules(), { id: c.userId, role: c.role }, claim.data.amount, { asOwner: !c.finance });
  const within = out.result === "approved";
  const made = await prisma.crewExpense.create({
    data: {
      ...claim.data, crewId: crew.id, offerId: offer?.id ?? null, productionId, hireId, flexNumber: fx.value,
      // Added by staff: approved by them only within their approval limit (13 Dec 2026), otherwise waiting for someone whose limit covers it
      source, addedById: c.userId, ...(within ? { status: "approved", checkedById: c.userId, checkedAt: new Date() } : { status: "submitted" }),
      ...(r.file && saved ? { receiptName: r.file.name, receiptMime: r.file.mime, receiptKey: saved.key, receiptData: saved.base64 } : {}),
    },
  });
  return NextResponse.json(expenseView((await loadExpense(made.id))!), { status: 201 });
}
