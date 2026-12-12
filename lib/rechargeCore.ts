// Production expenses recharged to the client (12 Dec 2026, Toby), with no database so the tests can use them.
// Three kinds of cost PSG pays on a show: PSG expenses on the Budget tab, haulage ticked rechargeable, and
// staff claims linked to the show. Every one is recharged unless Finance leave it out; no markup, VAT on the
// invoice; one draft invoice per show whenever Finance choose, a line per cost, coded 4906.

export const RECHARGE_NOMINAL = "4906"; // Rechargable Expenses
export type RechargeKind = "psg" | "haulage" | "claim";
export const KIND_LABEL: Record<RechargeKind, string> = { psg: "PSG expense", haulage: "Haulage", claim: "Expense claim" };

type Inv = { id: number; number: string | null; status: string; voidedAt?: Date | string | null } | null | undefined;
/** An invoice counts while it isn't void (a deleted draft is gone, so the cost is free again). */
export const liveInvoice = (i: Inv) => !!i && i.status !== "void" && !i.voidedAt;

export type RechargeState = "ready" | "invoiced" | "outside" | "left_out" | "not_ready";
export type RechargeItem = {
  kind: RechargeKind; id: number; date: string | null; description: string; supplier: string | null;
  amount: number; state: RechargeState; why: string | null;
  invoice: { id: number; number: string | null; status: string } | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);

/** Where a cost stands: on a Hub invoice, billed outside the Hub, left out, not ready yet (and why), or ready. */
function stateOf(x: { invoice: Inv; byHand: boolean; leftOut: boolean; amount: number; notReady: string | null }): { state: RechargeState; why: string | null } {
  if (liveInvoice(x.invoice)) return { state: "invoiced", why: null };
  if (x.byHand) return { state: "outside", why: null };
  if (x.leftOut) return { state: "left_out", why: null };
  if (x.notReady) return { state: "not_ready", why: x.notReady };
  if (!(x.amount > 0)) return { state: "not_ready", why: "No amount yet" };
  return { state: "ready", why: null };
}
const inv = (i: Inv) => (liveInvoice(i) ? { id: i!.id, number: i!.number, status: i!.status } : null);

/** A PSG expense on the Budget tab: billed at its Net Cost (committed, before VAT); spent is the Gross Cost,
 *  with VAT, so it's never billed (VAT goes on the invoice). Fixed 12 Dec 2026. */
export function psgItem(e: { id: number; description: string; supplier: string | null; spent: number; committed: number; paymentDue: Date | string | null; createdAt: Date | string; invoicedToClient: boolean; recharge: boolean; rechargeInvoice?: Inv }): RechargeItem {
  const amount = r2(e.committed || 0);
  const s = stateOf({ invoice: e.rechargeInvoice, byHand: e.invoicedToClient, leftOut: !e.recharge, amount, notReady: amount > 0 ? null : e.spent > 0 ? "Add its Net Cost (before VAT)" : null });
  return { kind: "psg", id: e.id, date: day(e.paymentDue ?? e.createdAt), description: e.description, supplier: e.supplier, amount, ...s, invoice: inv(e.rechargeInvoice) };
}

/** A haulage movement ticked rechargeable: billed at its actual cost; an estimate alone isn't billed. */
export function haulageItem(m: { id: number; haulageCompany: string; fromLocation: string; toLocation: string; cargo: string | null; departureAt: Date | string; actualCost: number | null; estimatedCost: number | null; rechargeable: boolean; recharge?: boolean; invoicedToClient: boolean; rechargeInvoice?: Inv }): RechargeItem {
  const amount = r2(m.actualCost ?? 0);
  const s = stateOf({ invoice: m.rechargeInvoice, byHand: m.invoicedToClient, leftOut: !m.rechargeable || m.recharge === false, amount, notReady: m.actualCost == null ? (m.estimatedCost ? "Only an estimate: add the actual cost" : "No cost yet") : null });
  return { kind: "haulage", id: m.id, date: day(m.departureAt), description: `${m.fromLocation} → ${m.toLocation}${m.cargo ? ` (${m.cargo})` : ""}`, supplier: m.haulageCompany, amount, ...s, invoice: inv(m.rechargeInvoice) };
}

/** A staff claim linked to the show: billed at its net once approved or paid. */
export function claimItem(c: { id: number; description: string; supplier: string | null; netAmount: number; date: Date | string | null; createdAt: Date | string; status: string; invoicedToClient: boolean; recharge: boolean; rechargeInvoice?: Inv }): RechargeItem {
  const amount = r2(c.netAmount || 0);
  const notReady = c.status === "rejected" ? "Rejected" : c.status === "approved" || c.status === "paid" ? null : "Waiting for approval";
  const s = stateOf({ invoice: c.rechargeInvoice, byHand: c.invoicedToClient, leftOut: !c.recharge || c.status === "rejected", amount, notReady });
  return { kind: "claim", id: c.id, date: day(c.date ?? c.createdAt), description: c.description, supplier: c.supplier, amount, ...s, invoice: inv(c.rechargeInvoice) };
}

const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The invoice lines for the costs chosen: a line each, oldest first, at cost with 20% VAT, coded 4906. */
export function rechargeLines(show: string, items: RechargeItem[]) {
  return [...items].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.id - b.id).map(x => ({
    description: `${show}\n${KIND_LABEL[x.kind]}: ${x.description}${x.supplier ? `, ${x.supplier}` : ""}${x.date ? ` (${fmtDay(x.date)})` : ""}`,
    quantity: 1, unitPrice: x.amount, vatRate: 20, nominalCode: RECHARGE_NOMINAL,
  }));
}

/** "psg:12" style keys, so Finance can choose costs of all three kinds in one list. */
export const itemKey = (x: { kind: RechargeKind; id: number }) => `${x.kind}:${x.id}`;
export function parseKeys(keys: unknown): { kind: RechargeKind; id: number }[] | null {
  if (!Array.isArray(keys)) return null;
  const out: { kind: RechargeKind; id: number }[] = [];
  for (const k of keys) {
    const m = /^(psg|haulage|claim):(\d+)$/.exec(String(k));
    if (m) out.push({ kind: m[1] as RechargeKind, id: Number(m[2]) });
  }
  return out;
}
