// Emailed invoices: one invoice, with the purchase orders and jobs it could go on (GET); correct what
// was read, set it aside or bring it back (PATCH). Finance only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toDate } from "@/lib/parse";
import { resolveParty } from "@/lib/invoiceParties";
import { INVOICE_SELECT, invoiceOut, poOptions, requireFinanceStaff, findCrew, crewBookings } from "@/lib/emailedInvoices";
import { normPo, rankPos, netOf, jobNumberIn, suggestFileAs, hasRoom } from "@/lib/invoiceInbox";
import { linePay, parseLines } from "@/lib/invoiceExpensesCore";
import { expenseRates } from "@/lib/crewExpenses";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const idOf = async (c: Ctx) => { const n = Number((await c.params).id); return Number.isInteger(n) ? n : null; };

export async function GET(_: NextRequest, ctx: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const inv = id ? await prisma.emailedInvoice.findUnique({ where: { id }, select: INVOICE_SELECT }) : null;
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const extra = await prisma.emailedInvoice.findUniqueOrThrow({ where: { id: inv.id }, select: { crewId: true, expenseLines: true } });
  const [pos, jobs, crewList, matched, budgetLines] = await Promise.all([
    poOptions(),
    prisma.job.findMany({ where: { status: "active" }, select: { id: true, number: true, title: true }, orderBy: { id: "desc" }, take: 400 }),
    // Freelancers: only project.invoices@ invoices are offered the crew list
    inv.mailbox === "project" ? prisma.crew.findMany({ select: { id: true, name: true, email: true }, orderBy: { name: "asc" }, take: 3000 }) : Promise.resolve([]),
    inv.mailbox !== "project" ? null
      : extra.crewId ? prisma.crew.findUnique({ where: { id: extra.crewId }, select: { id: true, name: true, email: true, company: true } })
      : findCrew(inv.fromAddress, inv.supplier, inv.fromName),
    // Split it (16 Dec 2026): the budget lines of shows still running, for a part on a show budget
    prisma.budgetLine.findMany({
      where: { production: { archived: false, status: { not: "closed" } } },
      select: { id: true, department: true, description: true, production: { select: { name: true } } },
      orderBy: [{ productionId: "desc" }, { department: "asc" }, { id: "asc" }], take: 3000,
    }),
  ]);
  // The supplier's default nominal code, if the name matches one supplier
  const party = inv.supplier ? await resolveParty("purchase", inv.supplier) : null;
  const supId = party && !("error" in party) ? party.supplierId : null;
  const supCodes = supId ? await prisma.supplier.findUnique({ where: { id: supId }, select: { defaultNominal: true, twsDefaultNominal: true } }) : null;
  const supplierNominal = supCodes?.defaultNominal ?? null;
  const supplierTwsNominal = supCodes?.twsDefaultNominal ?? null; // in TWS's own Sage (13 Dec 2026)
  const suggestedPos = rankPos({ poNumber: inv.poNumber, supplier: inv.supplier, net: netOf(inv) }, pos);
  const jobNo = jobNumberIn(inv.poNumber, inv.subject, inv.summary);
  const jobSeen = jobNo ? jobs.find(j => j.number === jobNo) ?? null : null;
  return NextResponse.json({
    invoice: invoiceOut(inv),
    suggestedAs: suggestFileAs(inv.mailbox, { crew: !!matched, job: !!jobSeen, po: suggestedPos[0]?.why === "PO number on the invoice" }),
    suggestedJobId: jobSeen?.id ?? null,
    supplierNominal, supplierTwsNominal,
    crew: matched, bookings: matched ? await crewBookings(matched.id, inv.id) : [], crewList,
    suggestedPos,
    // Freelancer invoices: the expense lines read from it, each with what PSG pays (mileage at the Hub's rate)
    expenses: inv.mailbox === "project" ? await expensesOut(extra.expenseLines) : null,
    // Only POs with something left to invoice (11 Dec 2026)
    pos: pos.filter(p => p.status !== "cancelled" && hasRoom(p)).slice(0, 600),
    jobs,
    lines: budgetLines.map(l => ({ id: l.id, label: `${l.production.name} › ${l.department}: ${l.description}` })),
  });
}

async function expensesOut(json: string | null) {
  const lines = parseLines(json);
  const { mileRate } = await expenseRates();
  return {
    read: lines != null, canRead: !!process.env.ANTHROPIC_API_KEY, mileRate,
    lines: (lines ?? []).map(l => ({ ...l, ...linePay(l, mileRate) })),
  };
}

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);
const money = (v: unknown) => {
  if (v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[£,\s]/g, ""));
  return Number.isFinite(n) && Math.abs(n) < 1e8 ? Math.round(n * 100) / 100 : undefined;
};

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const inv = id ? await prisma.emailedInvoice.findUnique({ where: { id }, select: { id: true, status: true } }) : null;
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (b.action === "set_aside") {
    if (inv.status !== "waiting") return NextResponse.json({ error: "Only a waiting invoice can be set aside" }, { status: 400 });
    const reason = str(b.reason, 300);
    if (!reason) return NextResponse.json({ error: "Say why it's being set aside (e.g. a statement, or already paid)" }, { status: 400 });
    await prisma.emailedInvoice.update({ where: { id: inv.id }, data: { status: "set_aside", setAsideReason: reason, doneById: who.userId, doneAt: new Date() } });
  } else if (b.action === "back") {
    if (inv.status !== "set_aside") return NextResponse.json({ error: "Only a set-aside invoice can go back on the list" }, { status: 400 });
    await prisma.emailedInvoice.update({ where: { id: inv.id }, data: { status: "waiting", setAsideReason: null, doneById: null, doneAt: null } });
  } else {
    if (inv.status !== "waiting") return NextResponse.json({ error: "It's already been dealt with" }, { status: 400 });
    const data: Record<string, unknown> = {};
    for (const k of ["supplier", "invoiceNumber", "summary"] as const) if (k in b) data[k] = str(b[k], k === "summary" ? 300 : 200);
    if ("poNumber" in b) data.poNumber = normPo(str(b.poNumber, 60));
    for (const k of ["issueDate", "dueDate"] as const) if (k in b) data[k] = toDate(b[k]) ?? null;
    for (const k of ["net", "vat", "gross"] as const) if (k in b) {
      const m = money(b[k]);
      if (m === undefined) return NextResponse.json({ error: `${k === "net" ? "Net" : k === "vat" ? "VAT" : "Gross"} must be an amount` }, { status: 400 });
      data[k] = m;
    }
    await prisma.emailedInvoice.update({ where: { id: inv.id }, data });
  }
  const out = await prisma.emailedInvoice.findUniqueOrThrow({ where: { id: inv.id }, select: INVOICE_SELECT });
  return NextResponse.json({ invoice: invoiceOut(out) });
}
