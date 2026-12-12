// Production expenses recharged to the client (12 Dec 2026, Toby): Finance › Money in › Production expenses
// lists each show's costs PSG has paid (PSG expenses, rechargeable haulage, approved staff claims) and makes
// one draft sales invoice per show for the ones Finance choose, a line per cost. Each cost is linked to its
// invoice, so it's never billed twice; deleting or voiding the draft frees it. Rules in lib/rechargeCore.ts.
import { prisma } from "@/lib/prisma";
import { saveLines } from "@/lib/salesInvoices";
import { logInvoice } from "@/lib/invoiceHistory";
import { claimItem, haulageItem, psgItem, rechargeLines, type RechargeItem, type RechargeKind } from "@/lib/rechargeCore";

const INV = { select: { id: true, number: true, status: true, voidedAt: true } } as const;
const PROD = { select: { id: true, name: true, entityId: true, archived: true, entity: { select: { name: true } }, bdClient: { select: { id: true, name: true } } } } as const;
type Prod = { id: number; name: string; entityId: number | null; archived: boolean; entity: { name: string } | null; bdClient: { id: number; name: string } | null };
const FREE = { OR: [{ rechargeInvoiceId: null }, { rechargeInvoice: { OR: [{ status: "void" }, { voidedAt: { not: null } }] } }] };

/** Every cost for the shows asked for (or all of them, company limits applied), as recharge items. */
async function itemsFor(where: { productionId?: number; entityIds?: number[] | null }) {
  const prodWhere = { ...(where.productionId ? { id: where.productionId } : {}), ...(where.entityIds ? { entityId: { in: where.entityIds } } : {}) };
  const [psg, haul, claims] = await Promise.all([
    prisma.expense.findMany({ where: { isPSGExpense: true, budgetLine: { production: prodWhere } }, select: { id: true, description: true, supplier: true, spent: true, committed: true, paymentDue: true, createdAt: true, invoicedToClient: true, recharge: true, rechargeInvoice: INV, budgetLine: { select: { production: PROD } } } }),
    prisma.haulageMovement.findMany({ where: { rechargeable: true, production: prodWhere }, select: { id: true, haulageCompany: true, fromLocation: true, toLocation: true, cargo: true, departureAt: true, actualCost: true, estimatedCost: true, rechargeable: true, recharge: true, invoicedToClient: true, rechargeInvoice: INV, production: PROD } }),
    prisma.productionExpense.findMany({ where: { productionId: { not: null }, productionLink: prodWhere }, select: { id: true, description: true, supplier: true, netAmount: true, date: true, createdAt: true, status: true, invoicedToClient: true, recharge: true, rechargeInvoice: INV, productionLink: PROD } }),
  ]);
  const out: { prod: Prod; item: RechargeItem }[] = [];
  for (const e of psg) out.push({ prod: e.budgetLine.production, item: psgItem(e) });
  for (const m of haul) out.push({ prod: m.production, item: haulageItem(m) });
  for (const c of claims) if (c.productionLink) out.push({ prod: c.productionLink, item: claimItem(c) });
  return out;
}

/** Shows with costs to recharge, each with its costs (newest first). Archived shows only while something waits. */
export async function rechargeList(opts: { entityIds?: number[] | null } = {}) {
  const rows = await itemsFor({ entityIds: opts.entityIds });
  const shows = new Map<number, { prod: Prod; items: RechargeItem[] }>();
  for (const r of rows) {
    const s = shows.get(r.prod.id) ?? { prod: r.prod, items: [] };
    s.items.push(r.item);
    shows.set(r.prod.id, s);
  }
  return [...shows.values()].map(({ prod, items }) => {
    items.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.id - a.id);
    const ready = items.filter(x => x.state === "ready");
    return {
      id: prod.id, name: prod.name, archived: prod.archived, client: prod.bdClient, entity: prod.entity?.name ?? null,
      items, ready: ready.length, readyTotal: Math.round(ready.reduce((t, x) => t + x.amount, 0) * 100) / 100,
      notReady: items.filter(x => x.state === "not_ready").length,
    };
  }).filter(s => !s.archived || s.ready || s.notReady).sort((a, b) => a.name.localeCompare(b.name));
}

/** Link a cost to an invoice, only while it's free (two presses at once: the second gets nothing). */
async function claim(kind: RechargeKind, id: number, invoiceId: number) {
  const where = { id, ...FREE };
  const data = { rechargeInvoiceId: invoiceId };
  const r = kind === "psg" ? await prisma.expense.updateMany({ where, data }) : kind === "haulage" ? await prisma.haulageMovement.updateMany({ where, data }) : await prisma.productionExpense.updateMany({ where, data });
  return r.count > 0;
}

/** One draft sales invoice for a show's costs ready to recharge (all of them, or those chosen), a line each. */
export async function makeRechargeInvoice(productionId: number, userId: number | null, chosen?: { kind: RechargeKind; id: number }[] | null) {
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { id: true, name: true, entityId: true, bdClient: { select: { id: true, name: true, billingName: true } } } });
  if (!p) return { error: "Not found" };
  if (!p.bdClient) return { error: `Give ${p.name} its client first (Edit production › Client)` };
  const want = chosen ? new Set(chosen.map(c => `${c.kind}:${c.id}`)) : null;
  const ready = (await itemsFor({ productionId })).map(r => r.item).filter(x => x.state === "ready" && (!want || want.has(`${x.kind}:${x.id}`)));
  if (!ready.length) return { error: "Nothing ready to recharge" };
  const invoice = await prisma.companyInvoice.create({
    data: {
      type: "sales", status: "draft", party: p.bdClient.billingName || p.bdClient.name, clientId: p.bdClient.id, entityId: p.entityId,
      production: p.name, productionId: p.id, description: `${p.name}: recharged production expenses`, forWhat: `Production expenses recharge: ${p.name}`,
    },
    select: { id: true },
  });
  const got: RechargeItem[] = [];
  for (const x of ready) if (await claim(x.kind, x.id, invoice.id)) got.push(x);
  if (!got.length) { await prisma.companyInvoice.delete({ where: { id: invoice.id } }); return { error: "Nothing ready to recharge" }; }
  await saveLines(invoice.id, rechargeLines(p.name, got));
  await logInvoice(invoice.id, "created", userId, { detail: `Draft made from ${p.name}'s production expenses (${got.length} cost${got.length === 1 ? "" : "s"})` });
  return { made: 1, invoiceId: invoice.id, costs: got.length };
}

/** Leave a cost out of recharging, or put it back. Haulage keeps its "Rechargeable to client" tick, so it stays listed. */
export async function setRecharge(kind: RechargeKind, id: number, recharge: boolean, productionId: number) {
  if (kind === "psg") return (await prisma.expense.updateMany({ where: { id, isPSGExpense: true, budgetLine: { productionId } }, data: { recharge } })).count > 0;
  if (kind === "haulage") return (await prisma.haulageMovement.updateMany({ where: { id, productionId }, data: { recharge } })).count > 0;
  return (await prisma.productionExpense.updateMany({ where: { id, productionId }, data: { recharge } })).count > 0;
}
