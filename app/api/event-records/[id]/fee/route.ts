// Events stage 1.3 (19 Dec 2026): the event management fee, set per deal — a set fee over agreed payments,
// or a weekly fee invoiced every few weeks (in advance or for weeks worked). The payments are FeeStage rows
// of kind "event" on the event's production, which Finance invoices from Finance › Production Management next
// to PM fees (Toby). GET: the events team but crew. PUT: the events lead, a director or Finance. Payments
// already on an invoice stay as they are (change them on the invoice).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { parseStages } from "@/lib/feeStages";
import { weeklyFeePayments, FEE_TYPES } from "@/lib/eventsCore";
import { toDate } from "@/lib/parse";
import { parsePerms } from "@/lib/permissions";
import { eventFeeWarning } from "@/lib/eventFeeWarn";

const live = (i: { status: string; voidedAt: Date | null } | null) => !!i && i.status !== "void" && !i.voidedAt;
const INV = { select: { id: true, number: true, status: true, voidedAt: true, sentAt: true, paidAt: true } } as const;

async function read(eventId: number, canEdit: boolean) {
  const e = await prisma.eventRecord.findUnique({
    where: { id: eventId },
    select: {
      feeType: true, fee: true, feeWeekly: true, feeEvery: true, feeInAdvance: true, feeFrom: true, feeTo: true, pmManaged: true,
      production: { select: { id: true, pmFee: true, startDate: true, endDate: true, feeStages: { orderBy: { sortOrder: "asc" }, include: { invoice: INV } } } },
    },
  });
  if (!e) return null;
  const { production: p, ...fee } = e;
  const shape = (s: (typeof p.feeStages)[number]) => ({ id: s.id, label: s.label, amount: s.amount, dueDate: s.dueDate, invoicedAt: s.invoicedAt, paidAt: s.paidAt, invoice: live(s.invoice) ? s.invoice : null });
  const pmStages = p.feeStages.filter(s => s.kind === "pm").map(shape);
  const paid = (l: ReturnType<typeof shape>[]) => l.filter(s => s.paidAt || s.invoice?.paidAt || s.invoice?.status === "paid").reduce((a, s) => a + s.amount, 0);
  const invoiced = (l: ReturnType<typeof shape>[]) => l.filter(s => s.invoice || s.invoicedAt).reduce((a, s) => a + s.amount, 0);
  return {
    ...fee, canEdit, buildStart: p.startDate, derigEnd: p.endDate,
    stages: p.feeStages.filter(s => s.kind === "event").map(shape),
    // The PM fee card (mock-up): only once PSG manage it; Finance sets it up from Production Management
    pm: e.pmManaged ? { fee: p.pmFee, paid: paid(pmStages), toInvoice: Math.max(0, (p.pmFee ?? pmStages.reduce((a, s) => a + s.amount, 0)) - invoiced(pmStages)), payments: pmStages.length } : null,
  };
}

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const got = await requireEvent(id);
  if ("error" in got) return got.error;
  if (got.v.eventsRole === "crew") return NextResponse.json({ error: "The fee isn't open to crew" }, { status: 403 });
  const r = got.v.eventsRole;
  return NextResponse.json({ ...(await read(got.event.id, r === "lead" || r === "director" || (r === "finance" && !parsePerms(got.v.permissions).financeViewOnly))), warning: await eventFeeWarning(got.event.id) });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const got = await requireEvent(id);
  if ("error" in got) return got.error;
  const r = got.v.eventsRole;
  if (r !== "lead" && r !== "director" && r !== "finance") return NextResponse.json({ error: "Only the events lead, a director or Finance set the event management fee" }, { status: 403 });
  if (r === "finance" && parsePerms(got.v.permissions).financeViewOnly) return NextResponse.json({ error: "Your Finance access is view only" }, { status: 403 });
  const e = got.event, pid = e.productionId;
  const body = await req.json().catch(() => ({}));
  const feeType = body?.feeType === "" || body?.feeType == null ? null : body.feeType;
  if (feeType !== null && !(feeType in FEE_TYPES)) return NextResponse.json({ error: "Choose a set fee or a weekly fee" }, { status: 400 });
  const num = (v: unknown) => (v === "" || v == null ? null : Number(v));
  const money = (v: unknown, what: string) => { const n = num(v); return n != null && (!Number.isFinite(n) || n < 0) ? { error: `${what} must be an amount` } : { n }; };

  const existing = await prisma.feeStage.findMany({ where: { productionId: pid, kind: "event" }, include: { invoice: { select: { number: true, status: true, voidedAt: true } } } });
  const invoiced = existing.filter(s => live(s.invoice));
  const ref = (s: (typeof existing)[number]) => (s.invoice?.number ? `invoice ${s.invoice.number}` : "a draft invoice");

  let data: Record<string, unknown> = {};
  let payments: { id?: number; label: string; amount: number; dueDate: string | null; invoicedAt?: string | null; paidAt?: string | null }[] = [];
  if (feeType === null) {
    if (invoiced.length) return NextResponse.json({ error: `"${invoiced[0].label}" is on ${ref(invoiced[0])}: void or delete that first` }, { status: 400 });
    data = { feeType: null, fee: null, feeWeekly: null, feeEvery: null, feeFrom: null, feeTo: null };
  } else if (feeType === "set") {
    const f = money(body.fee, "The fee");
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    const parsed = parseStages(body.stages ?? []);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error.replace("stage", "payment") }, { status: 400 });
    if (parsed.stages.some(s => s.milestone)) return NextResponse.json({ error: "Event payments are on a date" }, { status: 400 });
    for (const s of invoiced) {
      const sent = parsed.stages.find(x => x.id === s.id);
      if (!sent) return NextResponse.json({ error: `"${s.label}" is on ${ref(s)}: void or delete that first` }, { status: 400 });
      if (Math.abs(sent.amount - s.amount) > 0.005) return NextResponse.json({ error: `"${s.label}" is on ${ref(s)}: change the amount on the invoice` }, { status: 400 });
    }
    const total = parsed.stages.reduce((a, s) => a + s.amount, 0);
    if (f.n != null && parsed.stages.length && Math.abs(total - f.n) > 0.5) return NextResponse.json({ error: `The payments add up to £${total.toLocaleString("en-GB")}, not the fee of £${f.n.toLocaleString("en-GB")}` }, { status: 400 });
    const undated = parsed.stages.find(s => !s.dueDate && !invoiced.some(x => x.id === s.id));
    if (undated) return NextResponse.json({ error: `"${undated.label}" needs a date` }, { status: 400 });
    data = { feeType, fee: f.n, feeWeekly: null, feeEvery: null, feeFrom: null, feeTo: null };
    payments = parsed.stages;
  } else {
    const w = money(body.feeWeekly, "The weekly fee");
    if ("error" in w) return NextResponse.json({ error: w.error }, { status: 400 });
    if (!w.n) return NextResponse.json({ error: "Give the weekly fee" }, { status: 400 });
    const every = Math.round(Number(body.feeEvery) || 2);
    if (every < 1 || every > 12) return NextResponse.json({ error: "Invoice every 1 to 12 weeks" }, { status: 400 });
    const from = toDate(body.feeFrom) ?? null, to = toDate(body.feeTo) ?? null;
    if (!from || !to) return NextResponse.json({ error: "Give the weeks the fee runs from and to" }, { status: 400 });
    if (to < from) return NextResponse.json({ error: "The fee's last week is before its first" }, { status: 400 });
    const inAdvance = body.feeInAdvance !== false;
    data = { feeType, fee: null, feeWeekly: w.n, feeEvery: every, feeInAdvance: inAdvance, feeFrom: from, feeTo: to };
    // Invoices already made stay; the rest are worked out again from the weeks
    const made = new Set(invoiced.map(s => s.dueDate?.toISOString().slice(0, 10)));
    payments = [...invoiced.map(s => ({ id: s.id, label: s.label, amount: s.amount, dueDate: s.dueDate?.toISOString().slice(0, 10) ?? null })),
      ...weeklyFeePayments(w.n, every, inAdvance, from, to).filter(p => !made.has(p.dueDate ?? ""))]
      .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
  }

  const own = new Set(existing.map(s => s.id));
  const keepIds = payments.map(s => s.id).filter((x): x is number => !!x && own.has(x));
  const day = (v: string | null | undefined) => (v ? toDate(v) ?? null : null);
  await prisma.$transaction(async tx => {
    await tx.eventRecord.update({ where: { id: e.id }, data });
    await tx.feeStage.deleteMany({ where: { productionId: pid, kind: "event", id: { notIn: keepIds } } });
    for (const [i, s] of payments.entries()) {
      if (s.id && invoiced.some(x => x.id === s.id)) { await tx.feeStage.update({ where: { id: s.id }, data: { sortOrder: i, label: s.label } }); continue; }
      const row = { label: s.label, amount: s.amount, dueDate: s.dueDate ? new Date(`${s.dueDate.slice(0, 10)}T12:00:00Z`) : null, invoicedAt: day(s.invoicedAt), paidAt: day(s.paidAt), sortOrder: i, milestone: null, offsetDays: 0 };
      if (s.id && own.has(s.id)) await tx.feeStage.update({ where: { id: s.id }, data: row });
      else await tx.feeStage.create({ data: { ...row, productionId: pid, kind: "event" } });
    }
  });
  return NextResponse.json({ ...(await read(e.id, true)), warning: await eventFeeWarning(e.id) });
}
