// Cash flow (5 Dec 2026): everything the Hub knows is due in or out, from the database, as FlowLines.
//   In:  unpaid sales invoices (not drafts), repeating invoices still to be made (13 Dec 2026), PM fee
//        stages not yet paid, confirmed hires not yet invoiced, and Finance's own regular money in.
//   Out: unpaid purchase invoices, open crew pay / sub-hire / repair flags, purchase orders not yet
//        invoiced, show costs PSG pays that haven't gone for payment, and regular money out.
import { prisma } from "@/lib/prisma";
import { hireTotals } from "./rentals.ts";
import { expectedOn, occurrences, type FlowLine } from "./cashFlow.ts";
import { isEvery, upcomingDates } from "./recurringCore.ts";
import { cleanLines, lineTotals } from "./salesInvoiceCore.ts";

const r2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86400e3;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function cashFlowLines(opts: { to: string; today?: Date }): Promise<FlowLine[]> {
  const today = opts.today ?? new Date();
  const recent = new Date(today.getTime() - 180 * DAY);
  const [invoices, fees, hires, flags, pos, expenses, items] = await Promise.all([
    prisma.companyInvoice.findMany({
      // Drafts don't count, except a repeating invoice's draft waiting to be checked and sent (13 Dec 2026)
      where: { kind: "invoice", OR: [{ status: { notIn: ["draft", "paid", "void"] } }, { status: "draft", recurringId: { not: null } }] },
      select: { id: true, type: true, party: true, reference: true, number: true, netAmount: true, vatAmount: true, paidAmount: true, issueDate: true, dueDate: true, createdAt: true, entityId: true, rentalHire: { select: { entityId: true } } },
    }),
    prisma.feeStage.findMany({
      where: { paidAt: null, amount: { gt: 0 }, OR: [{ invoiceId: null }, { invoice: { status: { in: ["draft", "void"] } } }] }, // an issued invoice counts instead (12 Dec 2026)
      select: { id: true, label: true, amount: true, dueDate: true, invoicedAt: true, productionId: true, production: { select: { name: true, entityId: true, archived: true } } },
    }),
    prisma.rentalHire.findMany({
      where: { invoiceId: null, status: { in: ["confirmed", "out", "returned"] }, returnDate: { gte: recent } },
      select: {
        id: true, number: true, title: true, clientName: true, entityId: true, outDate: true, returnDate: true, chargeDays: true, chargeWeeks: true, rateBasis: true, discountPct: true, dealPrice: true, vatRate: true,
        entity: { select: { slug: true } },
        lines: { select: { quantity: true, dayRate: true, weekRate: true, unitPrice: true, discountPct: true, sectionId: true, rateBasis: true } },
        charges: { select: { quantity: true, unitPrice: true, sectionId: true } },
        sections: { select: { id: true, outDate: true, returnDate: true, chargeDays: true, chargeWeeks: true } },
      },
    }),
    prisma.financeFlag.findMany({
      where: { status: "open", kind: { in: ["crew_pay", "subhire", "repair"] } },
      select: { id: true, kind: true, party: true, description: true, netAmount: true, vatAmount: true, dueDate: true, flaggedAt: true, entityId: true },
    }),
    prisma.purchaseOrder.findMany({
      where: { status: { in: ["approved", "ordered", "delivered"] } },
      select: {
        id: true, number: true, supplierName: true, entityId: true, approvedAt: true, orderedAt: true, deliveredAt: true, createdAt: true,
        supplier: { select: { name: true } }, lines: { select: { quantity: true, unitCost: true } },
        emailedInvoices: { where: { status: "filed" }, select: { net: true, gross: true, vat: true, crewExpenses: { select: { amount: true } } } },
        invoiceSplits: { where: { emailedInvoice: { status: "filed" } }, select: { net: true } }, // split invoices' shares (16 Dec 2026)
      },
    }),
    prisma.expense.findMany({
      where: { isPSGExpense: true, issuedForPayment: false, OR: [{ spent: { gt: 0 } }, { committed: { gt: 0 } }] },
      select: {
        id: true, description: true, supplier: true, spent: true, committed: true, vatExempt: true, paymentDue: true, createdAt: true,
        budgetLine: { select: { production: { select: { id: true, name: true, entityId: true, archived: true } } } },
      },
    }),
    prisma.cashFlowItem.findMany({ where: { archived: false } }),
  ]);

  // A show cost that's come in as a supplier invoice is counted as that invoice, not twice (6 Dec 2026)
  const billed = new Set((await prisma.companyInvoice.findMany({ where: { type: "purchase", expenseId: { not: null }, status: { not: "void" } }, select: { expenseId: true } })).map(b => b.expenseId!));

  const lines: FlowLine[] = [];
  const add = (l: FlowLine | null) => { if (l && l.amount > 0.004 && l.date <= opts.to) lines.push({ ...l, amount: r2(l.amount) }); };

  for (const i of invoices) {
    const date = expectedOn(i.dueDate, i.issueDate ?? i.createdAt);
    if (!date) continue;
    const sales = i.type === "sales";
    add({ date, amount: i.netAmount + i.vatAmount - i.paidAmount, dir: sales ? "in" : "out", group: sales ? "Sales invoices" : "Purchase invoices", label: `${i.party}${i.number || i.reference ? ` · ${i.number ?? i.reference}` : ""}`, entityId: i.entityId ?? i.rentalHire?.entityId ?? null, link: `/finance${sales ? "" : "?tab=purchase"}` });
  }
  for (const f of fees) {
    if (f.production.archived) continue;
    // Invoiced: due 30 days after (or its due date); not yet invoiced: its due date, else 30 days from today
    const date = f.invoicedAt ? expectedOn(f.dueDate, f.invoicedAt) : expectedOn(f.dueDate, today);
    if (date) add({ date, amount: f.amount, dir: "in", group: "PM fees", label: `${f.production.name} · ${f.label}${f.invoicedAt ? "" : " (not invoiced yet)"}`, entityId: f.production.entityId, link: `/productions/${f.productionId}` });
  }
  for (const h of hires) {
    const t = hireTotals(h);
    const date = expectedOn(null, h.returnDate, 30);
    if (date) add({ date, amount: t.net + t.vat, dir: "in", group: "Hires to invoice", label: `${h.number} ${h.clientName ?? h.title}`, entityId: h.entityId, link: h.entity?.slug ? `/spaces/${h.entity.slug}/hires?hire=${h.id}` : null });
  }
  for (const f of flags) {
    const date = expectedOn(f.dueDate, f.flaggedAt, 14);
    if (date) add({ date, amount: f.netAmount + f.vatAmount, dir: "out", group: "Crew pay and sub-hires", label: `${f.party} · ${f.description}`, entityId: f.entityId, link: "/finance?tab=rentals" });
  }
  for (const p of pos) {
    const net = p.lines.reduce((a, l) => a + l.quantity * l.unitCost, 0);
    // labour only: a freelancer's expenses on the invoice aren't part of the PO (11 Dec 2026)
    const invoicedNet = p.emailedInvoices.reduce((a, e) => a + (e.net ?? (e.gross != null ? e.gross - (e.vat ?? 0) : 0)) - e.crewExpenses.reduce((x, c) => x + c.amount, 0), 0) + p.invoiceSplits.reduce((a, s) => a + s.net, 0);
    const left = net - invoicedNet;
    if (left <= 0.004) continue;
    const date = expectedOn(null, p.deliveredAt ?? p.orderedAt ?? p.approvedAt ?? p.createdAt, 30);
    if (date) add({ date, amount: left * 1.2, dir: "out", group: "Purchase orders", label: `${p.number} ${p.supplier?.name ?? p.supplierName ?? ""} (inc VAT, not invoiced yet)`.trim(), entityId: p.entityId, link: null });
  }
  for (const e of expenses) {
    const prod = e.budgetLine.production;
    if (prod.archived || billed.has(e.id)) continue;
    const net = e.spent > 0 ? e.spent : e.committed;
    const date = expectedOn(e.paymentDue, e.createdAt, 30);
    if (date) add({ date, amount: net * (e.vatExempt ? 1 : 1.2), dir: "out", group: "Show costs we pay", label: `${prod.name} · ${e.supplier ?? e.description}`, entityId: prod.entityId, link: `/productions/${prod.id}` });
  }
  // Repeating invoices (13 Dec 2026): each draft still to be made, expected when it falls due (the
  // client's terms from its invoice date). Drafts already made are sales invoices above once numbered.
  const reps = await prisma.recurringInvoice.findMany({ where: { active: true }, select: { id: true, description: true, lines: true, every: true, nextDate: true, dayOfMonth: true, endDate: true, entityId: true, client: { select: { name: true, paymentTermsDays: true } } } });
  const toDay = new Date(`${opts.to}T00:00:00Z`);
  for (const r of reps) {
    if (!isEvery(r.every)) continue;
    let raw: unknown = [];
    try { raw = JSON.parse(r.lines); } catch { raw = []; }
    const ls = cleanLines(raw);
    if ("error" in ls || !ls.length) continue;
    const gross = lineTotals(ls).gross;
    const terms = r.client.paymentTermsDays ?? 0;
    for (const on of upcomingDates(r.nextDate, r.every, toDay, r.endDate, 120, r.dayOfMonth)) {
      add({ date: expectedOn(null, on, terms)!, amount: gross, dir: "in", group: "Repeating invoices", label: `${r.client.name} · ${r.description} (made ${iso(on)})`, entityId: r.entityId, link: "/finance?tab=recurring" });
    }
  }
  const from = iso(today);
  for (const it of items) {
    for (const date of occurrences(it, from, opts.to)) add({ date, amount: it.amount, dir: it.direction === "in" ? "in" : "out", group: it.direction === "in" ? "Regular money in" : "Regular money out", label: it.label, entityId: it.entityId, link: null });
  }
  return lines.sort((a, b) => a.date.localeCompare(b.date));
}

/** Each company's latest bank balance. */
export async function latestBalances() {
  const all = await prisma.bankBalance.findMany({ orderBy: [{ asOf: "desc" }, { id: "desc" }], select: { id: true, entityId: true, amount: true, asOf: true, notes: true, setBy: { select: { name: true } } } });
  const seen = new Map<number, (typeof all)[number]>();
  for (const b of all) if (!seen.has(b.entityId)) seen.set(b.entityId, b);
  return [...seen.values()];
}
