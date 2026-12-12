// A hire or crew job flagged ready to invoice: Finance make its draft sales invoice from the Rentals &
// Crew tab when they're ready (12 Dec 2026, Toby), then finish and send it from the Hub. Not broken down: one line for the job (its number, then its
// name, then the amount) and one for its crew expenses (number, name, "Crew expenses"); the Crew expenses PDF is the client's breakdown.
// Flagging again brings a draft that's been made up to date; giving it a number marks the flag invoiced; paid in full
// marks a crew job's fees paid.
import { prisma } from "@/lib/prisma";
import { HIRE_INCLUDE } from "@/lib/rentalHires";
import { saveLines } from "@/lib/salesInvoices";
import { logInvoice } from "@/lib/invoiceHistory";

const r2 = (n: number) => Math.round(n * 100) / 100;
type Line = { description: string; quantity: number; unitPrice: number; vatRate: number };

/** The invoice lines for a hire's "invoice" or "fees" flag. They add up to the flag's net. */
export async function flagLines(f: { kind: string; hireId: number | null; netAmount: number }): Promise<Line[] | null> {
  if (!f.hireId || (f.kind !== "invoice" && f.kind !== "fees")) return null;
  const hire = await prisma.rentalHire.findUnique({ where: { id: f.hireId }, include: HIRE_INCLUDE });
  if (!hire) return null;
  const vatRate = hire.vatRate;
  const job = `${hire.number}\n${hire.title}`;
  const line = (description: string, amount: number): Line => ({ description, quantity: 1, unitPrice: r2(amount), vatRate });
  if (f.kind === "fees") return [line(job, f.netAmount)];
  // Crew expenses recharged onto the hire (travel and stay lines that came from a crew expense)
  const fromExpenses = await prisma.rentalHireCharge.findMany({ where: { hireId: hire.id, cost: { crewExpense: { isNot: null } } }, select: { quantity: true, unitPrice: true } });
  const expenses = r2(fromExpenses.reduce((s, c) => s + c.quantity * c.unitPrice, 0));
  const fees = hire.financeFlags.find(x => x.kind === "fees");
  const lines: Line[] = [];
  if (fees) {
    // Pennies of rounding between the recharge and the total go on the expenses line
    const rest = Math.abs(r2(f.netAmount - expenses)) < 0.05 ? 0 : r2(f.netAmount - expenses);
    if (expenses > 0.005) lines.push(line(`${job}\nCrew expenses`, r2(f.netAmount - rest)));
    if (Math.abs(rest) > 0.005) lines.push(line(`${job}\nChanges since the fees invoice`, rest)); // less, if the job came down
  } else {
    const jobNet = r2(f.netAmount - expenses);
    if (Math.abs(jobNet) > 0.005) lines.push(line(job, jobNet));
    if (expenses > 0.005) lines.push(line(`${job}\nCrew expenses`, expenses));
  }
  return lines.length ? lines : [line(job, f.netAmount)];
}

/** Make the flag's draft sales invoice (Finance's button), or bring one already made up to date while
 *  it's still a draft. `make: false` only updates: flagging again never makes one. */
export async function draftInvoiceForFlag(flagId: number, userId: number | null, make = true): Promise<number | null> {
  const f = await prisma.financeFlag.findUnique({ where: { id: flagId }, include: { salesInvoice: { select: { id: true, status: true, number: true, sentAt: true, voidedAt: true } } } });
  if (!f || f.status !== "open") return null;
  const lines = await flagLines(f);
  if (!lines) return null;
  const hire = (await prisma.rentalHire.findUnique({ where: { id: f.hireId! }, select: { number: true, title: true, kind: true, customerPo: true, clientId: true, productionId: true, production: { select: { name: true } } } }))!;
  const fields = {
    party: f.party, clientId: hire.clientId, description: f.description, dueDate: f.dueDate, notes: f.details,
    production: hire.production?.name ?? null, productionId: hire.productionId,
  };
  const inv = f.salesInvoice;
  if (inv) {
    if (inv.status !== "draft" || inv.number || inv.sentAt || inv.voidedAt) return inv.id; // issued: left as it is
    await prisma.companyInvoice.update({ where: { id: inv.id }, data: fields });
    await saveLines(inv.id, lines);
    await logInvoice(inv.id, "edited", userId, { detail: `Brought up to date from ${hire.number} when it was flagged again` });
    return inv.id;
  }
  if (!make) return null;
  const made = await prisma.companyInvoice.create({
    data: { type: "sales", status: "draft", reference: hire.customerPo || hire.number, // Order No on the invoice: their PO, else our job number
      entityId: f.entityId, issueDate: null,
      forWhat: `${hire.kind === "crew" ? "Crew job" : "Hire"} ${hire.number}: ${hire.title}`, ...fields },
    select: { id: true },
  });
  // One each: two flaggings at the same moment keep only the first
  const linked = await prisma.financeFlag.updateMany({ where: { id: f.id, salesInvoiceId: null }, data: { salesInvoiceId: made.id } });
  if (!linked.count) { await prisma.companyInvoice.delete({ where: { id: made.id } }); return null; }
  await saveLines(made.id, lines);
  await logInvoice(made.id, "created", userId, { detail: `Draft made from ${hire.number}, flagged ${f.kind === "fees" ? "for its fees before the job" : "ready to invoice"}` });
  return made.id;
}

/** A flag withdrawn: its draft goes too (an issued invoice stays). */
export async function dropFlagDraft(invoiceId: number | null) {
  if (!invoiceId) return;
  await prisma.companyInvoice.deleteMany({ where: { id: invoiceId, status: "draft", number: null, sentAt: null } });
}

/** The invoice was given a number, or paid: the flag follows it. */
export async function flagFollowsInvoice(invoiceId: number, userId: number | null = null) {
  const inv = await prisma.companyInvoice.findUnique({ where: { id: invoiceId }, select: { number: true, status: true, paidAt: true, financeFlag: { select: { id: true, kind: true, status: true, paidAt: true } } } });
  const f = inv?.financeFlag;
  if (!inv || !f || inv.status === "void") return;
  if (inv.number && f.status === "open") await prisma.financeFlag.update({ where: { id: f.id }, data: { status: "done", reference: inv.number, doneAt: new Date(), doneById: userId } });
  if (f.kind === "fees") {
    if (inv.status === "paid" && !f.paidAt) await prisma.financeFlag.update({ where: { id: f.id }, data: { paidAt: inv.paidAt ?? new Date() } });
    if (inv.status !== "paid" && f.paidAt) await prisma.financeFlag.update({ where: { id: f.id }, data: { paidAt: null } });
  }
}
