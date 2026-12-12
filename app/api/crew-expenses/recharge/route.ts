// Crew expenses stage 3 (6 Dec 2026): put a job number's approved claims on the client's bill, plus the
// recharge (2.5%). POST { project } (null for claims with no job number).
//   On a hire: each claim becomes a travel-and-stay cost on the hire (cost = what we pay the crew, client
//     price = that plus the recharge), so it's on the hire's charges and its invoice like any other.
//   Otherwise (a show or a typed job number): one draft sales invoice for them all, for Finance to check
//     and send.
// A claim is only ever recharged once; approved ones added later can be recharged on their own.
import { NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { expenseRates } from "@/lib/crewExpenses";
import { chargeOf, recharge } from "@/lib/crewExpensesCore";
import { HIRE_COST_KIND, mileageNote } from "@/lib/crewExpenseSheet";
import { saveCost } from "@/lib/hireCostsServer";
import { requireExpenseChecker, EXPENSE_INCLUDE, expenseView } from "@/lib/crewExpenseStaff";
import { CREW_EXPENSES_NOMINAL } from "@/lib/flagInvoices";

const r4 = (n: number) => Math.round(n * 10000) / 10000;

export async function POST(req: Request) {
  const c = await requireExpenseChecker();
  if ("error" in c) return c.error;
  const b = await req.json().catch(() => null) as { project?: unknown } | null;
  if (!b || !("project" in b)) return NextResponse.json({ error: "Which job number?" }, { status: 400 });
  const project = typeof b.project === "string" && b.project.trim() ? b.project.trim() : null;
  const rows = await prisma.crewExpense.findMany({
    where: { status: "approved", hireCostId: null, salesInvoiceId: null },
    include: { ...EXPENSE_INCLUDE, production: { select: { id: true, name: true, entityId: true, bdClient: { select: { id: true, name: true, paymentTermsDays: true } }, job: { select: { number: true } }, venueRef: { select: { name: true, city: true, postcode: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const mine = rows.filter(r => expenseView(r).project === project);
  if (!mine.length) return NextResponse.json({ error: "Nothing approved is waiting to go on the client's bill for that job number" }, { status: 409 });
  const { rechargePct } = await expenseRates();

  // On a hire: travel and stay on the hire
  let onHire = 0;
  const hires = new Set<string>();
  for (const e of mine) {
    const hire = e.offer?.job.hire ?? e.hire;
    if (!hire) continue;
    const mileage = e.kind === "mileage" && e.miles && e.mileRate;
    const qty = mileage ? e.miles! * (e.returnTrip ? 2 : 1) : 1;
    const unitCost = mileage ? e.mileRate! : e.amount;
    const cost = await saveCost(hire.id, {
      kind: HIRE_COST_KIND[e.kind] ?? "expense",
      what: (e.kind === "mileage" ? mileageNote({ ...expenseView(e), crew: e.crew.name }) : e.description).slice(0, 160) || null,
      crewId: e.crewId, who: null, hotelId: null, sectionId: null,
      date: e.date ? e.date.toISOString().slice(0, 10) : e.offer ? e.offer.job.date.toISOString().slice(0, 10) : null, endDate: null,
      quantity: qty, unitCost, unitPrice: r4(unitCost * (1 + rechargePct / 100)),
      supplierName: e.crew.name, reference: `Crew expense ${e.id}`, status: "booked", notes: e.shift ? `Shift: ${e.shift}` : null,
    });
    if (cost) { await prisma.crewExpense.update({ where: { id: e.id }, data: { hireCostId: cost.id, rechargedAt: new Date() } }); onHire++; hires.add(hire.number); }
  }

  // Everything else: one draft sales invoice
  const rest = mine.filter(e => !(e.offer?.job.hire ?? e.hire));
  let invoice: { id: number; netAmount: number } | null = null;
  if (rest.length) {
    const total = Math.round(rest.reduce((s, e) => s + chargeOf(e), 0) * 100) / 100; // mileage at the Hub's rate (11 Dec 2026)
    const net = recharge(total, rechargePct);
    const prod = rest.map(e => e.production ?? null).find(Boolean) ?? null;
    const showName = prod?.name ?? rest.map(e => e.offer?.job.production?.name).find(Boolean) ?? null;
    invoice = await prisma.companyInvoice.create({
      data: {
        type: "sales", status: "draft", reference: project,
        party: prod?.bdClient?.name ?? showName ?? "Client to fill in",
        clientId: prod?.bdClient?.id ?? null,
        description: `Crew expenses recharge${project ? ` · ${project}` : ""} (${rest.length} claim${rest.length === 1 ? "" : "s"}, ${rechargePct}% added)`,
        production: showName, netAmount: net, vatAmount: Math.round(net * 0.2 * 100) / 100,
        entityId: prod?.entityId ?? null,
        nominalCode: CREW_EXPENSES_NOMINAL, // Rechargable Expenses in Sage (12 Dec 2026)
        notes: rest.map(e => `${e.crew.name}: ${e.description} £${chargeOf(e).toFixed(2)}`).join("\n").slice(0, 2000),
      },
      select: { id: true, netAmount: true },
    });
    await prisma.crewExpense.updateMany({ where: { id: { in: rest.map(e => e.id) } }, data: { salesInvoiceId: invoice.id, rechargedAt: new Date() } });
    await logInvoice(invoice.id, "created", c.userId, { detail: `Draft raised from ${rest.length} crew expense claim${rest.length === 1 ? "" : "s"}` });
  }
  return NextResponse.json({ onHire, hires: [...hires], invoice });
}
