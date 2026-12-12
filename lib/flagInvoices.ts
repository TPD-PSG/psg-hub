// A hire or crew job flagged ready to invoice: Finance make its draft sales invoice from the Rentals &
// Crew tab when they're ready (12 Dec 2026, Toby), then finish and send it from the Hub. Not broken down: one line for the job (its number, then its
// name, then the amount) and one for its crew expenses (number, name, "Crew expenses"); the Crew expenses PDF is the client's breakdown.
// Flagging again brings a draft that's been made up to date; giving it a number marks the flag invoiced; paid in full
// marks a crew job's fees paid.
import { prisma } from "@/lib/prisma";
import { HIRE_INCLUDE } from "@/lib/rentalHires";
import { saveLines } from "@/lib/salesInvoices";
import { logInvoice } from "@/lib/invoiceHistory";
import { FILLS } from "@/lib/crewPickCore";

const r2 = (n: number) => Math.round(n * 100) / 100;
type Line = { description: string; quantity: number; unitPrice: number; vatRate: number; nominalCode?: string | null };

// Sage sales codes for crew jobs (12 Dec 2026, Toby): the job's fees go to Local Crewing when everyone
// booked is crew, else Production Staffing (freelancers); its crew expenses to Rechargable Expenses.
// Finance can change a line's code on the draft.
export const CREW_FEES_NOMINAL = "4007", FREELANCER_FEES_NOMINAL = "4008", CREW_EXPENSES_NOMINAL = "4906";
async function feesNominal(hireId: number) {
  const picks = await prisma.crewPlanPick.findMany({ where: { status: { in: FILLS }, crewId: { not: null }, plan: { hireId, isTemplate: false, status: { not: "cancelled" } } }, select: { crew: { select: { workerType: true } } } });
  return picks.length && picks.every(p => p.crew?.workerType === "crew") ? CREW_FEES_NOMINAL : FREELANCER_FEES_NOMINAL;
}

/** The invoice lines for a hire's "invoice" or "fees" flag. They add up to the flag's net. */
export async function flagLines(f: { kind: string; hireId: number | null; jobId?: number | null; jobPaymentId?: number | null; netAmount: number; vatAmount?: number }): Promise<Line[] | null> {
  // A TWS build's invoice (12 Dec 2026): one line, the build number, its name and which payment
  if (f.kind === "tws_invoice" && f.jobId) {
    const [job, pay] = await Promise.all([
      prisma.job.findUnique({ where: { id: f.jobId }, select: { number: true, title: true } }),
      f.jobPaymentId ? prisma.jobPayment.findUnique({ where: { id: f.jobPaymentId }, select: { label: true } }) : null,
    ]);
    if (!job) return null;
    const vatRate = f.netAmount > 0 && f.vatAmount != null ? Math.round((f.vatAmount / f.netAmount) * 1000) / 10 : 20;
    return [{ description: [job.number, job.title, pay?.label].filter(Boolean).join("\n"), quantity: 1, unitPrice: r2(f.netAmount), vatRate }];
  }
  if (!f.hireId || (f.kind !== "invoice" && f.kind !== "fees")) return null;
  const hire = await prisma.rentalHire.findUnique({ where: { id: f.hireId }, include: HIRE_INCLUDE });
  if (!hire) return null;
  const vatRate = hire.vatRate;
  const job = `${hire.number}\n${hire.title}`;
  const crewJob = hire.kind === "crew";
  const feeCode = crewJob ? await feesNominal(hire.id) : null; // a kit hire's lines are left to Sage's settings
  const line = (description: string, amount: number, nominalCode = feeCode): Line => ({ description, quantity: 1, unitPrice: r2(amount), vatRate, nominalCode });
  if (f.kind === "fees") return [line(job, f.netAmount)];
  // Crew expenses recharged onto the hire (travel and stay lines that came from a crew expense)
  const fromExpenses = await prisma.rentalHireCharge.findMany({ where: { hireId: hire.id, cost: { crewExpense: { isNot: null } } }, select: { quantity: true, unitPrice: true } });
  const expenses = r2(fromExpenses.reduce((s, c) => s + c.quantity * c.unitPrice, 0));
  const fees = hire.financeFlags.find(x => x.kind === "fees");
  const lines: Line[] = [];
  if (fees) {
    // Pennies of rounding between the recharge and the total go on the expenses line
    const rest = Math.abs(r2(f.netAmount - expenses)) < 0.05 ? 0 : r2(f.netAmount - expenses);
    if (expenses > 0.005) lines.push(line(`${job}\nCrew expenses`, r2(f.netAmount - rest), CREW_EXPENSES_NOMINAL));
    if (Math.abs(rest) > 0.005) lines.push(line(`${job}\nChanges since the fees invoice`, rest)); // less, if the job came down
  } else {
    const jobNet = r2(f.netAmount - expenses);
    if (Math.abs(jobNet) > 0.005) lines.push(line(job, jobNet));
    if (expenses > 0.005) lines.push(line(`${job}\nCrew expenses`, expenses, CREW_EXPENSES_NOMINAL));
  }
  return lines.length ? lines : [line(job, f.netAmount)];
}

/** Rentals and crew have no bank account of their own (12 Dec 2026, Toby): their invoices are
 *  Production Solutions Group's, so they print PSG's bank details. TWS builds stay TWS's. */
async function psgEntityId() {
  const e = await prisma.entity.findFirst({ where: { name: { startsWith: "Production Solutions" } }, select: { id: true }, orderBy: { id: "asc" } });
  return e?.id ?? null;
}

/** What the invoice is for: the hire or crew job, or the TWS build. */
async function sourceOf(f: { hireId: number | null; jobId: number | null }) {
  if (f.jobId) {
    const j = await prisma.job.findUnique({ where: { id: f.jobId }, select: { number: true, title: true, clientId: true, forProduction: { select: { id: true, name: true } }, quotes: { where: { status: "accepted" }, orderBy: { decidedAt: "desc" }, take: 1, select: { customerPo: true } } } });
    return j && { number: j.number, title: j.title, what: "TWS build", customerPo: j.quotes[0]?.customerPo ?? null, clientId: j.clientId, productionId: j.forProduction?.id ?? null, production: j.forProduction };
  }
  if (!f.hireId) return null;
  const h = await prisma.rentalHire.findUnique({ where: { id: f.hireId }, select: { number: true, title: true, kind: true, customerPo: true, clientId: true, productionId: true, production: { select: { name: true } } } });
  return h && { ...h, what: h.kind === "crew" ? "Crew job" : "Hire" };
}

/** Make the flag's draft sales invoice (Finance's button), or bring one already made up to date while
 *  it's still a draft. `make: false` only updates: flagging again never makes one. */
export async function draftInvoiceForFlag(flagId: number, userId: number | null, make = true): Promise<number | null> {
  const f = await prisma.financeFlag.findUnique({ where: { id: flagId }, include: { salesInvoice: { select: { id: true, status: true, number: true, sentAt: true, voidedAt: true } } } });
  if (!f || f.status !== "open") return null;
  const lines = await flagLines(f);
  if (!lines) return null;
  const hire = await sourceOf(f);
  if (!hire) return null;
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
      entityId: f.jobId ? f.entityId : (await psgEntityId()) ?? f.entityId, issueDate: null,
      forWhat: `${hire.what} ${hire.number}: ${hire.title}`, ...fields },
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
