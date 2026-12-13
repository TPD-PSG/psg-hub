// Finance › Projections (13 Dec 2026, Toby: "build the group P&L and balance sheet"): the whole group's P&L
// and balance sheet for one year, added up from each company's newest version — Sage code by Sage code and
// month by month for the P&L, line by line for the balance sheet — with each company's headline figures
// beside it. Money between the companies isn't taken out. Pure (relative imports only) so tests can use it.
import { GROUPS, corporationTax, type BalanceSheet, type Group, type PL, type PLRow, type PLSection } from "./projectionsPL.ts";

/** pl: the company's own P&L; plGroup: the same without its inter-company lines (for the group's sales and
 *  costs). Tax always stays the company's own. */
export type GroupCompany = { entityId: number; name: string; label: string; versionId: number; pl: PL; bs: BalanceSheet; plGroup?: PL };
export type GroupBS = {
  rows: { group: Group; start: number; end: number }[]; cash: { start: number; end: number };
  assets: { start: number; end: number }; liabilities: { start: number; end: number }; net: { start: number; end: number };
  equity: { start: number; end: number }; check: number;
};
export type GroupSummary = { entityId: number; name: string; label: string; versionId: number; sales: number; gross: number; net: number; tax: number; afterTax: number; cashEnd: number; netAssetsEnd: number; balances: boolean };

const p2 = (n: number) => Math.round(n * 100) / 100;
const addM = (a: number[], b: number[]) => a.map((x, i) => p2(x + (b[i] ?? 0)));
const zero = () => Array(12).fill(0) as number[];
const SECTION_KEYS: PLSection["key"][] = ["sales", "cos", "overheads"];
const both = (f: (b: BalanceSheet) => { start: number; end: number }, list: GroupCompany[]) =>
  ({ start: p2(list.reduce((t, c) => t + f(c.bs).start, 0)), end: p2(list.reduce((t, c) => t + f(c.bs).end, 0)) });

/** The group's P&L: each Sage code's months added across the companies (rows keep the lines that fed them).
 *  Inter-company lines are left out of the sales and costs; each company's own tax is added up. */
export function groupPL(list: GroupCompany[]): PL {
  const P = (c: GroupCompany) => c.plGroup ?? c.pl;
  const sections: PLSection[] = SECTION_KEYS.map(key => {
    const byCode = new Map<string, PLRow>();
    for (const c of list) for (const r of P(c).sections.find(s => s.key === key)?.rows ?? []) {
      const had = byCode.get(r.code);
      byCode.set(r.code, had ? { code: r.code, months: addM(had.months, r.months), total: p2(had.total + r.total), lines: [...had.lines, ...r.lines] } : { ...r, months: [...r.months], lines: [...r.lines] });
    }
    const rows = [...byCode.values()].filter(r => Math.round(r.total) !== 0 || r.months.some(m => Math.round(m) !== 0)).sort((a, b) => a.code.localeCompare(b.code));
    const months = list.reduce((m, c) => addM(m, P(c).sections.find(s => s.key === key)?.months ?? zero()), zero());
    return { key, rows, months, total: p2(list.reduce((t, c) => t + (P(c).sections.find(s => s.key === key)?.total ?? 0), 0)) };
  });
  const extrasBy = new Map<string, PL["extras"][number]>();
  for (const c of list) for (const e of P(c).extras) {
    const k = `${e.section}|${e.code}|${e.label}`, had = extrasBy.get(k);
    extrasBy.set(k, had ? { ...had, months: addM(had.months, e.months), total: p2(had.total + e.total) } : { ...e, months: [...e.months] });
  }
  const withTax = list.filter(c => c.pl.ct);
  const netTotal = p2(list.reduce((t, c) => t + P(c).netTotal, 0));
  const tax = p2(withTax.reduce((t, c) => t + c.pl.ct!.tax, 0));
  return {
    sections,
    extras: [...extrasBy.values()],
    gross: list.reduce((m, c) => addM(m, P(c).gross), zero()), grossTotal: p2(list.reduce((t, c) => t + P(c).grossTotal, 0)),
    net: list.reduce((m, c) => addM(m, P(c).net), zero()), netTotal,
    // each company's own estimate, added up (associated = how many companies' estimates are in it)
    ct: withTax.length ? {
      taxable: p2(withTax.reduce((t, c) => t + c.pl.ct!.taxable, 0)), tax, associated: withTax.length,
      lossIn: p2(withTax.reduce((t, c) => t + (c.pl.ct!.lossIn ?? 0), 0)), lossUsed: p2(withTax.reduce((t, c) => t + (c.pl.ct!.lossUsed ?? 0), 0)), lossOut: p2(withTax.reduce((t, c) => t + (c.pl.ct!.lossOut ?? 0), 0)),
    } : null,
    afterTax: list.length ? p2(netTotal - tax) : null,
  };
}

/** Inter-company lines (13 Dec 2026): each pair of companies, what one says it pays the other and what the other
 *  says it gets (year totals, with VAT), so a one-sided or different figure shows. */
export type InterLine = { from: number; to: number; amount: number; saidBy: number };
export function interPairs(lines: InterLine[], names: Map<number, string>) {
  const pairs = new Map<string, { from: number; to: number; paid: number; got: number }>();
  for (const l of lines) {
    const k = `${l.from}>${l.to}`;
    const p = pairs.get(k) ?? { from: l.from, to: l.to, paid: 0, got: 0 };
    if (l.saidBy === l.from) p.paid = p2(p.paid + l.amount); else p.got = p2(p.got + l.amount);
    pairs.set(k, p);
  }
  return [...pairs.values()].map(p => ({ ...p, fromName: names.get(p.from) ?? "?", toName: names.get(p.to) ?? "?", matches: Math.abs(p.paid - p.got) < 1 }));
}

/** The group's balance sheet: each line added across the companies, start and year end. */
export function groupBS(list: GroupCompany[]): GroupBS {
  const rows = GROUPS.map(group => ({
    group,
    start: p2(list.reduce((t, c) => t + (c.bs.rows.find(r => r.group === group)?.start ?? 0), 0)),
    end: p2(list.reduce((t, c) => t + (c.bs.rows.find(r => r.group === group)?.end ?? 0), 0)),
  }));
  return {
    rows, cash: both(b => b.cash, list), assets: both(b => b.assets, list), liabilities: both(b => b.liabilities, list),
    net: both(b => b.net, list), equity: both(b => b.equity, list), check: p2(list.reduce((t, c) => t + c.bs.check, 0)),
  };
}

/** One line per company: its headline P&L and year-end figures, for the table beside the group totals. */
export function groupSummary(list: GroupCompany[]): GroupSummary[] {
  return list.map(c => ({
    entityId: c.entityId, name: c.name, label: c.label, versionId: c.versionId,
    sales: c.pl.sections.find(s => s.key === "sales")?.total ?? 0, gross: c.pl.grossTotal, net: c.pl.netTotal,
    tax: c.pl.ct?.tax ?? 0, afterTax: c.pl.afterTax ?? c.pl.netTotal, cashEnd: c.bs.cash.end, netAssetsEnd: c.bs.net.end,
    balances: Math.abs(c.bs.check) < 1,
  }));
}

/** Group relief (13 Dec 2026): this year's trading losses in one company set against this year's profits in the
 *  others (after their own losses brought forward), largest profit first, each company's tax worked out again
 *  at its own limits. Only for a 75% group: the accountant says whether it applies and how it's shared. */
export function groupRelief(list: GroupCompany[]) {
  const withTax = list.filter(c => c.pl.ct);
  let losses = p2(withTax.reduce((t, c) => t + Math.max(0, -c.pl.ct!.taxable), 0));
  const available = losses;
  const profits = withTax
    .map(c => ({ c, profit: p2(Math.max(0, c.pl.ct!.taxable - (c.pl.ct!.lossUsed ?? 0))) }))
    .filter(x => x.profit > 0).sort((a, b) => b.profit - a.profit);
  let saving = 0;
  const used: { entityId: number; name: string; set: number; taxBefore: number; taxAfter: number }[] = [];
  for (const { c, profit } of profits) {
    if (losses <= 0) break;
    const set = p2(Math.min(profit, losses));
    losses = p2(losses - set);
    const after = corporationTax(p2(profit - set), c.pl.ct!.associated);
    saving = p2(saving + c.pl.ct!.tax - after);
    used.push({ entityId: c.entityId, name: c.name, set, taxBefore: c.pl.ct!.tax, taxAfter: after });
  }
  return { available, used, saving, left: losses };
}

