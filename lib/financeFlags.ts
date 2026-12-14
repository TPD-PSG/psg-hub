// Finance flags (3 Dec 2026): the rentals team flags what Finance needs to do (a hire ready to
// invoice, a booked person ready to pay, a sub-hire cost ready to pay); Finance does it in Sage,
// ticks the flag off and can note the reference. Nothing is created in the Hub's invoices.
import { prisma } from "@/lib/prisma";
import { jobPay, parseRun } from "@/lib/crewRun";
import { canAccess, parsePerms } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { HIRE_INCLUDE } from "@/lib/rentalHires";
import { hireTotals, invoiceDue, feesFirstOf } from "@/lib/rentals";
import { draftInvoiceForFlag } from "@/lib/flagInvoices";

export const FLAG_KINDS = { invoice: "Ready to invoice", fees: "Crew job fees to invoice", crew_pay: "Crew ready to pay", subhire: "Sub-hire ready to pay", repair: "Repair ready to pay", cost: "Travel or stay ready to pay", tws_invoice: "TWS build to invoice" } as const;
export type FlagKind = keyof typeof FLAG_KINDS;


/** What Finance sees with each flag. */
export const FLAG_OUT = {
  entity: { select: { id: true, name: true, slug: true } },
  hire: { select: { id: true, number: true, title: true } },
  job: { select: { id: true, number: true, title: true } },
  jobPayment: { select: { label: true, sortOrder: true } },
  salesInvoice: { select: { id: true, number: true, status: true } },
  flaggedBy: { select: { name: true } },
  doneBy: { select: { name: true } },
} as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: Date) => d.toISOString().slice(0, 10);
const gbpTxt = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What one booked person on a job is paid, ex VAT (null if the job has no pay). */
export const payEach = (j: { payRate: number | null; payUnit: string; hours: number | null; runDays?: string | null }) => jobPay(j);

export type Draft = { key: string; entityId: number; kind: FlagKind; hireId: number | null; crewOfferId?: number; subHireId?: number; repairId?: number; costId?: number; party: string; description: string; netAmount: number; vatAmount: number; dueDate: Date | null; details: string | null };

/** Crew expenses recharged onto a hire (its travel and stay charges that came from a claim), ex VAT. */
async function crewExpenseCharges(hireId: number) {
  const rows = await prisma.rentalHireCharge.findMany({ where: { hireId, cost: { crewExpense: { isNot: null } } }, select: { quantity: true, unitPrice: true } });
  return r2(rows.reduce((a, c) => a + c.quantity * c.unitPrice, 0));
}

/** Work out the flag for something on a hire, or say why it can't be flagged yet. */
export async function draftFlag(hireId: number, b: { kind?: unknown; offerId?: unknown; subHireId?: unknown; costId?: unknown }): Promise<{ draft: Draft } | { error: string; status?: number }> {
  const hire = await prisma.rentalHire.findUnique({ where: { id: hireId }, include: HIRE_INCLUDE });
  if (!hire) return { error: "Not found", status: 404 };
  const base = { entityId: hire.entityId, hireId: hire.id };
  // A crew job's fees on their own (12 Dec 2026): before the job, for clients who pay first; or, any crew
  // job, after it while the crew's expenses are still coming in (14 Dec 2026, Toby: "hold off expenses ...
  // but still want to invoice for the fees"). Crew expenses already on the job are left out; they and
  // anything added later go on the second invoice ("Flag expenses and extras to invoice").
  if (b.kind === "fees") {
    if (hire.kind !== "crew") return { error: "Only crew jobs have their fees invoiced on their own" };
    if (!["confirmed", "out", "returned"].includes(hire.status)) return { error: "Confirm the job before flagging its fees" };
    if (!hire.clientName) return { error: "Add the client's name first" };
    if (hire.financeFlags.some(f => f.kind === "invoice")) return { error: "The job is already flagged to invoice in full. Ask Finance to take that off first.", status: 409 };
    const t = hireTotals({ ...hire, lines: hire.lines.map(l => ({ ...l, weightKg: l.product.weightKg })) });
    const exp = await crewExpenseCharges(hire.id);
    const net = r2(t.net - exp), vat = r2((net * hire.vatRate) / 100);
    if (net <= 0) return { error: "There's nothing to invoice: the job's fees come to £0" };
    const now = new Date(); now.setUTCHours(0, 0, 0, 0);
    const before = new Date(hire.outDate.getTime() - 86400000);
    const ahead = before >= now && feesFirstOf(hire);
    return { draft: { ...base, key: `fees:${hire.id}`, kind: "fees", party: hire.clientName, description: `Crew job ${hire.number}: ${hire.title} · fees${ahead ? ", to be paid before the job" : ", expenses to follow"}`, netAmount: net, vatAmount: vat, dueDate: ahead ? before : invoiceDue(hire.paymentTerms, now, now),
      details: [`${hire.entity.name} · first day ${day(hire.outDate)}, last day ${day(hire.returnDate)}`, ahead ? "The client pays before the job. Crew expenses and anything added later go on a second invoice after it." : "The fees only. Crew expenses go on a second invoice once they're all in.", exp > 0.005 ? `Crew expenses already on the job (${gbpTxt(exp)}) are left for the second invoice.` : null, hire.customerPo ? `Customer PO ${hire.customerPo}` : null, hire.clientEmail ? `Invoice to ${hire.clientEmail}` : null, hire.production ? `Production: ${hire.production.name}` : null].filter(Boolean).join("\n") } };
  }
  if (b.kind === "invoice") {
    if (!["confirmed", "out", "returned"].includes(hire.status)) return { error: "Confirm the hire before flagging it to invoice" };
    if (!hire.clientName) return { error: "Add the client's name first" };
    const t = hireTotals({ ...hire, lines: hire.lines.map(l => ({ ...l, weightKg: l.product.weightKg })) });
    if (t.net <= 0) return { error: "There's nothing to invoice: the hire comes to £0" };
    const now = new Date(); now.setUTCHours(0, 0, 0, 0);
    // Fees already invoiced before the job: this one is only what's been added since (expenses, extras)
    const fees = hire.financeFlags.find(f => f.kind === "fees");
    if (fees) {
      const net = r2(t.net - fees.netAmount), vat = r2(t.vat - fees.vatAmount);
      if (net <= 0.005) return { error: "There's nothing more to invoice: the fees invoice before the job covers it all" };
      return { draft: { ...base, key: `invoice:${hire.id}`, kind: "invoice", party: hire.clientName, description: `Crew job ${hire.number}: ${hire.title} · expenses and anything added after the fees invoice`, netAmount: net, vatAmount: Math.max(0, vat), dueDate: invoiceDue(hire.paymentTerms, now, now),
        details: [`${hire.entity.name} · first day ${day(hire.outDate)}, last day ${day(hire.returnDate)}`, `The job comes to ${gbpTxt(t.net)} + VAT; the fees invoice before the job was ${gbpTxt(fees.netAmount)} + VAT${fees.reference ? ` (ref ${fees.reference})` : ""}.`, hire.customerPo ? `Customer PO ${hire.customerPo}` : null, hire.clientEmail ? `Invoice to ${hire.clientEmail}` : null].filter(Boolean).join("\n") } };
    }
    const crewJob = hire.kind === "crew";
    return { draft: { ...base, key: `invoice:${hire.id}`, kind: "invoice", party: hire.clientName, description: `${crewJob ? "Crew job" : "Hire"} ${hire.number}: ${hire.title}`, netAmount: t.net, vatAmount: t.vat, dueDate: invoiceDue(hire.paymentTerms, now, hire.outDate),
      details: [crewJob ? `${hire.entity.name} · first day ${day(hire.outDate)}, last day ${day(hire.returnDate)}` : `${hire.entity.name} · out ${day(hire.outDate)}, back ${day(hire.returnDate)} · ${t.days} day${t.days === 1 ? "" : "s"} charged`, hire.paymentTerms ? `Terms: ${hire.paymentTerms}` : null, hire.customerPo ? `Customer PO ${hire.customerPo}` : null, hire.clientEmail ? `Invoice to ${hire.clientEmail}` : null, hire.production ? `Production: ${hire.production.name}` : null].filter(Boolean).join("\n") } };
  }
  if (b.kind === "crew_pay") {
    const offerId = Number(b.offerId);
    const o = Number.isInteger(offerId) ? await prisma.crewOffer.findUnique({ where: { id: offerId }, include: { crew: { select: { name: true } }, job: true } }) : null;
    if (!o || o.job.hireId !== hire.id) return { error: "That person isn't on this hire's crew", status: 404 };
    if (o.status !== "booked") return { error: `${o.crew.name} isn't booked` };
    const pay = payEach(o.job);
    if (!pay) return { error: "Set the job's pay first" };
    return { draft: { ...base, key: `crew:${o.id}`, kind: "crew_pay", crewOfferId: o.id, party: o.crew.name, description: `${o.job.role}, ${(() => { const run = parseRun(o.job.runDays); return run && run.length > 1 ? `${run.length} days from ${run[0].date ?? day(o.job.date)}` : day(o.job.date); })()} · hire ${hire.number}`, netAmount: pay, vatAmount: 0, dueDate: null,
      details: [`${hire.title}`, o.job.callTime ? `Call ${o.job.callTime}${o.job.endTime ? `–${o.job.endTime}` : ""}` : null, o.job.payUnit === "hour" ? `£${o.job.payRate} an hour × ${o.job.hours ?? 0} hours` : null].filter(Boolean).join("\n") } };
  }
  if (b.kind === "subhire") {
    const id = Number(b.subHireId);
    const s = Number.isInteger(id) ? hire.subHires.find(x => x.id === id) : null;
    if (!s) return { error: "That sub-hire isn't on this hire", status: 404 };
    const party = s.supplier?.name ?? s.supplierName;
    if (!party) return { error: "Add who it's hired from first" };
    if (!s.cost || s.cost <= 0) return { error: "Add what it costs first" };
    return { draft: { ...base, key: `subhire:${s.id}`, kind: "subhire", subHireId: s.id, party, description: `Sub-hire: ${s.quantity} × ${s.description} · hire ${hire.number}`, netAmount: r2(s.cost), vatAmount: 0, dueDate: null,
      details: [`${hire.title} · out ${day(hire.outDate)}, back ${day(hire.returnDate)}`, `Status: ${s.status}`].join("\n") } };
  }
  if (b.kind === "cost") {
    const id = Number(b.costId);
    const c = Number.isInteger(id) ? await prisma.rentalHireCost.findFirst({ where: { id, hireId: hire.id }, include: { crew: { select: { name: true } } } }) : null;
    if (!c) return { error: "That isn't on this hire's travel and stay", status: 404 };
    // Mileage and per diems are paid to the person; anything else to whoever it's booked with
    const party = c.supplierName ?? (["mileage", "per_diem"].includes(c.kind) ? c.crew?.name ?? c.who : null);
    if (!party) return { error: "Add who's paid first" };
    const net = r2(c.quantity * c.unitCost);
    if (net <= 0) return { error: "Add what it costs first" };
    return { draft: { ...base, key: `cost:${c.id}`, kind: "cost", costId: c.id, party, description: `${c.description} · hire ${hire.number}`, netAmount: net, vatAmount: 0, dueDate: null,
      details: [hire.title, c.date ? `${day(c.date)}${c.endDate ? ` to ${day(c.endDate)}` : ""}` : null, c.reference ? `Ref ${c.reference}` : null, c.notes].filter(Boolean).join("\n") } };
  }
  return { error: "Flag an invoice, crew pay, a sub-hire or a travel and stay cost" };
}

/** On confirming a crew job whose fees come first: flag them to Finance (12 Dec 2026). Quietly
 *  does nothing for other jobs, or when the fees are already flagged. */
export async function flagFeesOnConfirm(hireId: number, userId: number): Promise<"flagged" | "already" | "no" | string> {
  const h = await prisma.rentalHire.findUnique({ where: { id: hireId }, select: { kind: true, feesFirst: true, client: { select: { creditTerms: true } }, financeFlags: { where: { kind: "fees" }, select: { id: true } } } });
  if (!h || !feesFirstOf(h)) return "no";
  if (h.financeFlags.length) return "already";
  const d = await draftFlag(hireId, { kind: "fees" });
  if ("error" in d) return d.error;
  const r = await raiseFlag(d.draft, userId);
  return "error" in r ? r.error : "flagged";
}

/** Raise the flag, or bring an open one up to date. A done one is left alone (409). */
export async function raiseFlag(d: Draft, userId: number): Promise<{ flag: { id: number }; created: boolean } | { error: string; status: number }> {
  const had = await prisma.financeFlag.findUnique({ where: { key: d.key } });
  if (had?.status === "done") return { error: "Finance has already dealt with this. Ask them if it needs changing.", status: 409 };
  const amounts = { party: d.party, description: d.description, netAmount: d.netAmount, vatAmount: d.vatAmount, dueDate: d.dueDate, details: d.details };
  if (had) {
    const flag = await prisma.financeFlag.update({ where: { id: had.id }, data: amounts });
    await draftInvoiceForFlag(flag.id, userId, false).catch(e => console.error("[finance flag] draft invoice", e instanceof Error ? e.message : e)); // a draft Finance made follows
    return { flag, created: false };
  }
  try {
    const flag = await prisma.financeFlag.create({ data: { ...d, flaggedById: userId } });
    await tellFinance(flag.id).catch(e => console.error("[finance flag] notify", e instanceof Error ? e.message : e));
    return { flag, created: true };
  } catch (e) {
    // Two clicks at the same moment: the key is unique, so the second just updates
    if ((e as { code?: string }).code !== "P2002") throw e;
    const now = await prisma.financeFlag.findUnique({ where: { key: d.key } });
    if (!now) throw e;
    return { flag: now, created: false };
  }
}

/** Tell everyone with Finance (who can see that company), by their notification settings. */
export async function tellFinance(flagId: number) {
  const f = await prisma.financeFlag.findUnique({ where: { id: flagId }, include: { entity: { select: { name: true } } } });
  if (!f) return;
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
  const ids = users.filter(u => {
    if (u.role === "admin") return true;
    const p = parsePerms(u.permissions);
    if (!canAccess(p, "finance", u.role)) return false;
    const limit = p.entityIds ?? p.spaceEntityIds;
    return !Array.isArray(limit) || limit.map(Number).includes(f.entityId);
  }).map(u => u.id);
  const money = `£${(f.netAmount + f.vatAmount).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  await notify(ids, { title: `${FLAG_KINDS[f.kind as FlagKind] ?? "Flagged"}: ${f.party} · ${money}`, body: `${f.description} (${f.entity.name})`, link: "/finance?tab=rentals", kind: "finance_flag" });
}

/** Round 4 audit: changes that would alter what Finance has already invoiced or paid are refused.
 *  Returns the reason, or null when it's fine to go ahead. */
export async function settledReason(o: { hireId?: number | null; costId?: number | null; repairId?: number | null }): Promise<string | null> {
  if (o.hireId && await prisma.financeFlag.count({ where: { key: `invoice:${o.hireId}`, status: "done" } })) return "Finance has already invoiced this hire. Ask Finance to reopen its invoice flag first.";
  if (o.costId && await prisma.financeFlag.count({ where: { costId: o.costId, status: "done" } })) return "Finance has already paid this cost. Ask Finance to reopen its flag first.";
  if (o.repairId && await prisma.financeFlag.count({ where: { repairId: o.repairId, status: "done" } })) return "Finance has already paid this repair. Ask Finance to reopen its flag first.";
  return null;
}
