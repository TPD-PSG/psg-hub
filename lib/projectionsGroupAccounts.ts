// Finance › Projections (13 Dec 2026, Toby: "build the group P&L and balance sheet"): the whole group's P&L
// and balance sheet for one year, added up from each company's newest version — Sage code by Sage code and
// month by month for the P&L, line by line for the balance sheet — with each company's headline figures
// beside it. Money between the companies isn't taken out. Pure (relative imports only) so tests can use it.
import { GROUPS, type BalanceSheet, type Group, type PL, type PLRow, type PLSection } from "./projectionsPL.ts";

export type GroupCompany = { entityId: number; name: string; label: string; versionId: number; pl: PL; bs: BalanceSheet };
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

/** The group's P&L: each Sage code's months added across the companies (rows keep the lines that fed them). */
export function groupPL(list: GroupCompany[]): PL {
  const sections: PLSection[] = SECTION_KEYS.map(key => {
    const byCode = new Map<string, PLRow>();
    for (const c of list) for (const r of c.pl.sections.find(s => s.key === key)?.rows ?? []) {
      const had = byCode.get(r.code);
      byCode.set(r.code, had ? { code: r.code, months: addM(had.months, r.months), total: p2(had.total + r.total), lines: [...had.lines, ...r.lines] } : { ...r, months: [...r.months], lines: [...r.lines] });
    }
    const rows = [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
    const months = list.reduce((m, c) => addM(m, c.pl.sections.find(s => s.key === key)?.months ?? zero()), zero());
    return { key, rows, months, total: p2(list.reduce((t, c) => t + (c.pl.sections.find(s => s.key === key)?.total ?? 0), 0)) };
  });
  const extrasBy = new Map<string, PL["extras"][number]>();
  for (const c of list) for (const e of c.pl.extras) {
    const k = `${e.section}|${e.code}|${e.label}`, had = extrasBy.get(k);
    extrasBy.set(k, had ? { ...had, months: addM(had.months, e.months), total: p2(had.total + e.total) } : { ...e, months: [...e.months] });
  }
  const withTax = list.filter(c => c.pl.ct);
  return {
    sections,
    extras: [...extrasBy.values()],
    gross: list.reduce((m, c) => addM(m, c.pl.gross), zero()), grossTotal: p2(list.reduce((t, c) => t + c.pl.grossTotal, 0)),
    net: list.reduce((m, c) => addM(m, c.pl.net), zero()), netTotal: p2(list.reduce((t, c) => t + c.pl.netTotal, 0)),
    // each company's own estimate, added up (associated = how many companies' estimates are in it)
    ct: withTax.length ? { taxable: p2(withTax.reduce((t, c) => t + c.pl.ct!.taxable, 0)), tax: p2(withTax.reduce((t, c) => t + c.pl.ct!.tax, 0)), associated: withTax.length } : null,
    afterTax: list.length ? p2(list.reduce((t, c) => t + (c.pl.afterTax ?? c.pl.netTotal), 0)) : null,
  };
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
