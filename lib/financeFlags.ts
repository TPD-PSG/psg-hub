// Finance flags (3 Dec 2026): the rentals team flags what Finance needs to do (a hire ready to
// invoice, a booked person ready to pay, a sub-hire cost ready to pay); Finance does it in Sage,
// ticks the flag off and can note the reference. Nothing is created in the Hub's invoices.
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { HIRE_INCLUDE } from "@/lib/rentalHires";
import { hireTotals, invoiceDue } from "@/lib/rentals";

export const FLAG_KINDS = { invoice: "Ready to invoice", crew_pay: "Crew ready to pay", subhire: "Sub-hire ready to pay", repair: "Repair ready to pay" } as const;
export type FlagKind = keyof typeof FLAG_KINDS;


/** What Finance sees with each flag. */
export const FLAG_OUT = {
  entity: { select: { id: true, name: true, slug: true } },
  hire: { select: { id: true, number: true, title: true } },
  flaggedBy: { select: { name: true } },
  doneBy: { select: { name: true } },
} as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: Date) => d.toISOString().slice(0, 10);

/** What one booked person on a job is paid, ex VAT (null if the job has no pay). */
export const payEach = (j: { payRate: number | null; payUnit: string; hours: number | null }) =>
  j.payRate == null ? null : r2(j.payUnit === "hour" ? j.payRate * (j.hours ?? 0) : j.payRate);

export type Draft = { key: string; entityId: number; kind: FlagKind; hireId: number | null; crewOfferId?: number; subHireId?: number; repairId?: number; party: string; description: string; netAmount: number; vatAmount: number; dueDate: Date | null; details: string | null };

/** Work out the flag for something on a hire, or say why it can't be flagged yet. */
export async function draftFlag(hireId: number, b: { kind?: unknown; offerId?: unknown; subHireId?: unknown }): Promise<{ draft: Draft } | { error: string; status?: number }> {
  const hire = await prisma.rentalHire.findUnique({ where: { id: hireId }, include: HIRE_INCLUDE });
  if (!hire) return { error: "Not found", status: 404 };
  const base = { entityId: hire.entityId, hireId: hire.id };
  if (b.kind === "invoice") {
    if (!["confirmed", "out", "returned"].includes(hire.status)) return { error: "Confirm the hire before flagging it to invoice" };
    if (!hire.clientName) return { error: "Add the client's name first" };
    const t = hireTotals({ ...hire, lines: hire.lines.map(l => ({ ...l, weightKg: l.product.weightKg })) });
    if (t.net <= 0) return { error: "There's nothing to invoice: the hire comes to £0" };
    const now = new Date(); now.setUTCHours(0, 0, 0, 0);
    return { draft: { ...base, key: `invoice:${hire.id}`, kind: "invoice", party: hire.clientName, description: `Hire ${hire.number}: ${hire.title}`, netAmount: t.net, vatAmount: t.vat, dueDate: invoiceDue(hire.paymentTerms, now, hire.outDate),
      details: [`${hire.entity.name} · out ${day(hire.outDate)}, back ${day(hire.returnDate)} · ${t.days} day${t.days === 1 ? "" : "s"} charged`, hire.paymentTerms ? `Terms: ${hire.paymentTerms}` : null, hire.customerPo ? `Customer PO ${hire.customerPo}` : null, hire.clientEmail ? `Invoice to ${hire.clientEmail}` : null, hire.production ? `Production: ${hire.production.name}` : null].filter(Boolean).join("\n") } };
  }
  if (b.kind === "crew_pay") {
    const offerId = Number(b.offerId);
    const o = Number.isInteger(offerId) ? await prisma.crewOffer.findUnique({ where: { id: offerId }, include: { crew: { select: { name: true } }, job: true } }) : null;
    if (!o || o.job.hireId !== hire.id) return { error: "That person isn't on this hire's crew", status: 404 };
    if (o.status !== "booked") return { error: `${o.crew.name} isn't booked` };
    const pay = payEach(o.job);
    if (!pay) return { error: "Set the job's pay first" };
    return { draft: { ...base, key: `crew:${o.id}`, kind: "crew_pay", crewOfferId: o.id, party: o.crew.name, description: `${o.job.role}, ${day(o.job.date)} · hire ${hire.number}`, netAmount: pay, vatAmount: 0, dueDate: null,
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
  return { error: "Flag an invoice, crew pay or a sub-hire" };
}

/** Raise the flag, or bring an open one up to date. A done one is left alone (409). */
export async function raiseFlag(d: Draft, userId: number): Promise<{ flag: { id: number }; created: boolean } | { error: string; status: number }> {
  const had = await prisma.financeFlag.findUnique({ where: { key: d.key } });
  if (had?.status === "done") return { error: "Finance has already dealt with this. Ask them if it needs changing.", status: 409 };
  const amounts = { party: d.party, description: d.description, netAmount: d.netAmount, vatAmount: d.vatAmount, dueDate: d.dueDate, details: d.details };
  if (had) return { flag: await prisma.financeFlag.update({ where: { id: had.id }, data: amounts }), created: false };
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
