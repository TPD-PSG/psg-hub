// Approval limits (13 Dec 2026, Toby): "money needs to be able to move on just my say so", but "someone
// junior can approve smaller amounts; over a certain amount they need approval". The rules, free of the
// database so tests can check them:
//   - people who can pay alone (Toby to start; when the list isn't set, admins) have no limit, may approve
//     what they typed in or made themselves, and tick bank checks on their own changes
//   - everyone else approves up to their own limit, set by an admin; with no limit set they can't approve,
//     except a budget owner saying "we got this" on their own invoices, up to the budget-owner limit
//   - nobody else approves what they typed in or made, or OKs the same thing twice
export type Rules = { payAlone: number[] | null; limits: Record<string, number>; ownerLimit: number };
export type Person = { id: number; role: string };
export const DEFAULT_OWNER_LIMIT = 1000;

export const paysAlone = (r: Rules, p: Person) => (r.payAlone ? r.payAlone.includes(p.id) : p.role === "admin");

/** The most this person can approve. asOwner: they're approving as its budget owner (not as Finance). */
export function limitOf(r: Rules, p: Person, asOwner = false): number {
  if (paysAlone(r, p)) return Infinity;
  const own = r.limits[String(p.id)];
  if (typeof own === "number" && own >= 0) return own;
  return asOwner ? r.ownerLimit : 0;
}

export const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What happens when this person approves `amount`: approved, a first OK that waits for someone whose
 *  limit covers it, or refused with the reason. */
export function approvalOutcome(r: Rules, p: Person, amount: number, o: { madeBy?: number | null; okBy?: number | null; asOwner?: boolean; what?: string } = {}):
  { result: "approved" } | { result: "ok"; limit: number } | { result: "refused"; error: string } {
  const what = o.what ?? "it";
  const alone = paysAlone(r, p);
  if (o.madeBy && o.madeBy === p.id && !alone) return { result: "refused", error: `You made ${what}, so someone else approves it` };
  if (o.okBy && o.okBy === p.id && !alone) return { result: "refused", error: `You've OK'd ${what} already: it needs someone whose approval limit covers ${money(amount)}` };
  const limit = limitOf(r, p, !!o.asOwner);
  if (amount <= limit + 0.004) return { result: "approved" };
  if (limit <= 0) return { result: "refused", error: "You don't have an approval limit yet: ask an admin to set one" };
  return { result: "ok", limit };
}

/** Parses the saved settings (bad or missing values fall back to the defaults). */
export function rulesFrom(raw: { payAlone?: string | null; limits?: string | null; ownerLimit?: string | null }): Rules {
  let payAlone: number[] | null = null;
  const limits: Record<string, number> = {};
  try { const a = raw.payAlone ? JSON.parse(raw.payAlone) : null; if (Array.isArray(a)) payAlone = a.map(Number).filter(n => Number.isInteger(n) && n > 0); } catch { /* default */ }
  try { const l = raw.limits ? JSON.parse(raw.limits) : {}; if (l && typeof l === "object") for (const [k, v] of Object.entries(l)) if (typeof v === "number" && v >= 0) limits[k] = v; } catch { /* default */ }
  const o = Number(raw.ownerLimit);
  return { payAlone, limits, ownerLimit: raw.ownerLimit != null && raw.ownerLimit !== "" && isFinite(o) && o >= 0 ? o : DEFAULT_OWNER_LIMIT };
}
