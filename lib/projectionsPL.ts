// Finance › Projections stage 3 (13 Dec 2026): the monthly P&L and the balance sheet, worked out from a
// version's weekly cash lines (after their rules), with no database.
//
// P&L: counted when paid, like the workbook. A line goes in the P&L when its Sage code is 4000 or above
// (4xxx sales, 5xxx–6xxx cost of sales, 7xxx–9xxx overheads), without its VAT. A week counts in the month
// its Friday falls in (14 Dec 2026, Toby: "payroll is paid on the final Friday of the month", so a month's
// last week is the one holding its last Friday; w/c 30 March 2026 is April); weeks outside April–March (a 53rd week) are left out. Depreciation (when switched on)
// and changes in stock, money owed to us and money we owe (when year-end figures are typed) are added;
// corporation tax is estimated on the year.
//
// Balance sheet: from last year end's figures. Lines on balance-sheet codes (below 4000) move their own
// account — 0xxx fixed assets, 1xxx stock / debtors / other assets, 2110 corporation tax, 22xx VAT and
// payroll, 23xx loans, 3xxx capital and reserves — so with the cash from the weekly grid it always balances.
import type { Section } from "./projectionsCore.ts";

const DAY = 86400e3;
const p2 = (n: number) => Math.round(n * 100) / 100;
const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const sum = (a: number[]) => p2(a.reduce((x, y) => x + y, 0));

// ── Balance-sheet accounts by Sage code ────────────────────────────────────
export const GROUPS = ["fixed", "stock", "debtors", "otherAssets", "creditors", "ct", "vat", "payroll", "loans", "capital", "reserves"] as const;
export type Group = (typeof GROUPS)[number];
export const GROUP_LABELS: Record<Group, string> = {
  fixed: "Fixed assets", stock: "Stock", debtors: "Money owed to us (debtors)", otherAssets: "Other assets",
  creditors: "Money we owe (creditors)", ct: "Corporation tax owed", vat: "VAT owed", payroll: "PAYE, NI and pensions owed",
  loans: "Loans and hire purchase", capital: "Share capital", reserves: "Reserves (profit kept)",
};
export const ASSETS: Group[] = ["fixed", "stock", "debtors", "otherAssets"];
export const LIABILITIES: Group[] = ["creditors", "ct", "vat", "payroll", "loans"];
/** The starting figures typed in (VAT and cash come from the version; reserves balance it). */
export const TYPED_GROUPS: Group[] = ["fixed", "stock", "debtors", "otherAssets", "creditors", "ct", "payroll", "loans", "capital"];
export const isPL = (code: string) => code >= "4000";

/** Which account a balance-sheet code belongs to ("bank" = cash; null = a P&L code). */
export function groupOf(code: string): Group | "bank" | null {
  if (isPL(code)) return null;
  const n = Number(code.slice(0, 4));
  if (n < 1000) return "fixed";
  if (n < 1100) return "stock";
  if (n < 1200) return "debtors";
  if (n < 1300) return "bank";
  if (n < 2000) return "otherAssets";
  if (n === 2110) return "ct";
  if (n < 2200) return "creditors";
  if (n < 2210) return "vat";
  if (n < 2300) return "payroll";
  if (n < 3000) return "loans";
  if (n < 3100) return "capital";
  return "reserves";
}
const isAsset = (g: Group) => ASSETS.includes(g);

// ── Months ─────────────────────────────────────────────────────────────────
export const MONTH_NAMES = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
/** The P&L month (0 = April … 11 = March) a week counts in: its Friday's month, kept inside the year. */
export function monthOfWeek(monday: string, yearEnd: string): number {
  const thu = new Date(utc(monday).getTime() + 4 * DAY); // the Friday
  const end = utc(yearEnd);
  const start = new Date(Date.UTC(end.getUTCFullYear() - 1, end.getUTCMonth(), end.getUTCDate() + 1));
  if (thu < start) return 0;
  if (thu > end) return 11;
  return (thu.getUTCMonth() - start.getUTCMonth() + 12) % 12;
}

/** The weeks up to the year end (their Friday on or before 31 March; an early week counts in April). A
 *  53-week projection's last week usually belongs to the next year, so the P&L and balance sheet leave it out. */
export function weeksInYear(dates: string[], yearEnd: string): number[] {
  const end = utc(yearEnd);
  return dates.map((d, i) => ({ i, thu: new Date(utc(d).getTime() + 4 * DAY) })).filter(x => x.thu <= end).map(x => x.i);
}

// ── Loan interest ──────────────────────────────────────────────────────────
// 14 Dec 2026 (Toby: "Yes, add a rate"): a loan repayment line with a rate and what's owed at the start.
// Interest builds up week by week on what's still owed (rate ÷ 52 a week); each repayment pays the interest
// built up first and the rest comes off the loan. Interest goes in the P&L on 7903, the rest moves the loan.
// Interest still built up at the year end (repayments too small) is added to the loan in the last week, and
// counts in the P&L then (14 Dec 2026).
export const LOAN_INTEREST_CODE = "7903";
export const LOAN_INTEREST_NAME = "Loan interest paid";
/** Can this line carry a rate: a repayment (money out) in Loans and finance on a loan code (23xx). */
export const isLoanLine = (l: { section: string; dir: string; nominalCode: string }) => l.section === "debt" && l.dir === "out" && /^23\d\d$/.test(l.nominalCode);
export function loanSplit(amounts: number[], rate: number, owed: number) {
  const capital = amounts.map(() => 0), interest = amounts.map(() => 0);
  let left = Math.max(0, owed), built = 0;
  amounts.forEach((x, i) => {
    built += left * (rate / 100) / 52;
    if (!x) return;
    if (x < 0) { capital[i] = x; left -= x; return; } // money back on the line adds to the loan
    const int = Math.min(x, built);
    interest[i] = p2(int); capital[i] = p2(x - int);
    built -= int; left = Math.max(0, left - (x - int));
  });
  // what the repayments didn't cover goes on the loan in the last week (a capital "repayment" below nothing)
  const added = p2(built);
  if (added > 0 && amounts.length) {
    const z = amounts.length - 1;
    interest[z] = p2(interest[z] + added); capital[z] = p2(capital[z] - added); left += added;
  }
  return { capital, interest, owedEnd: p2(left), interestTotal: sum(interest), capitalTotal: sum(capital), unpaid: added };
}

// ── Counted when earned ────────────────────────────────────────────────────
// 14 Dec 2026 (Toby: "all"): the P&L as the work is done rather than when the money moves. Clients pay
// debtor-days after the work, so a week's sales are what's received that many days later; we pay suppliers
// creditor-days after, so a week's costs are what's paid that many days later. Days go to whole weeks. The
// last weeks' work is paid after the year end, so it's taken as what was paid in those weeks (steady
// trade); what's paid in the first weeks was for last year's work. Wages and NI (70xx), bank charges and
// interest (79xx), depreciation and the like (8xxx and up) and tax are paid when due, so don't move.
export const shiftsWhenEarned = (code: string, dir: "in" | "out") =>
  dir === "in" ? code >= "4000" && code < "5000" : (code >= "5000" && code < "7000") || (code >= "7100" && code < "7900");
export function shiftWeeks(a: number[], k: number): number[] {
  if (k <= 0) return [...a];
  return a.map((x, i) => (i + k < a.length ? a[i + k] : x));
}
export type EarnedSide = { days: number; weeks: number; paid: number; earlier: number; later: number; earned: number };
export function earnedLines(lines: PLLine[], debtorDays: number, creditorDays: number, noShift: Set<number> = new Set()) {
  const kd = Math.round(Math.max(0, debtorDays) / 7), kc = Math.round(Math.max(0, creditorDays) / 7);
  const side = (days: number, weeks: number): EarnedSide => ({ days, weeks, paid: 0, earlier: 0, later: 0, earned: 0 });
  const sales = side(debtorDays, kd), costs = side(creditorDays, kc);
  const out = lines.map(l => {
    if (l.replaced || !isPL(l.nominalCode) || noShift.has(l.id) || !shiftsWhenEarned(l.nominalCode, l.dir)) return l;
    const k = l.dir === "in" ? kd : kc, t = l.dir === "in" ? sales : costs;
    const ex = l.amounts.map(x => exVat(l, x));
    t.paid += sum(ex); t.earlier += sum(ex.slice(0, k)); t.later += sum(ex.slice(Math.max(0, ex.length - k)));
    return { ...l, amounts: shiftWeeks(l.amounts, k) };
  });
  for (const t of [sales, costs]) { t.paid = p2(t.paid); t.earlier = p2(Math.min(t.earlier, t.paid)); t.later = p2(t.weeks ? t.later : 0); if (!t.weeks) t.earlier = 0; t.earned = p2(t.paid - t.earlier + t.later); }
  return { lines: out, sales, costs };
}

// ── Corporation tax ────────────────────────────────────────────────────────
/** Corporation tax on a year's taxable profit (from April 2023): 19% up to £50,000, 25% over £250,000,
 *  marginal relief between; the limits are shared with associated companies. */
export function corporationTax(taxable: number, associated = 0) {
  if (taxable <= 0) return 0;
  const share = 1 + Math.max(0, Math.floor(associated));
  const lower = 50000 / share, upper = 250000 / share;
  if (taxable <= lower) return p2(taxable * 0.19);
  if (taxable >= upper) return p2(taxable * 0.25);
  return p2(taxable * 0.25 - (3 / 200) * (upper - taxable));
}

// ── Inputs ─────────────────────────────────────────────────────────────────
export type PLLine = { id: number; section: Section; dir: "in" | "out"; nominalCode: string; vat: boolean; partEntityId: number | null; amounts: number[]; replaced: boolean };
export type Start = Partial<Record<Group, number>>;
export type YearEndTyped = { stock?: number | null; debtors?: number | null; creditors?: number | null };
export type PLSettings = {
  dates: string[]; yearEnd: string; entityId: number;
  openingBalance: number; openingVat: number; vatWorked: boolean; vatPaid: number; closingCash: number;
  start: Start; yearEndTyped: YearEndTyped; depYears: number; depOpening: number; aia: boolean; associated: number;
  /** trading losses brought forward from earlier years (13 Dec 2026), set against this year's taxable profit */
  lossIn?: number;
};
const exVat = (l: PLLine, x: number) => (l.vat ? x / 1.2 : x);

export type PLRow = { code: string; months: number[]; total: number; lines: number[] };
export type PLSection = { key: "sales" | "cos" | "overheads"; rows: PLRow[]; months: number[]; total: number };
export type PL = {
  sections: PLSection[]; gross: number[]; grossTotal: number; net: number[]; netTotal: number;
  extras: { code: string; label: string; section: "sales" | "cos" | "overheads"; months: number[]; total: number }[];
  ct: { taxable: number; tax: number; associated: number; lossIn: number; lossUsed: number; lossOut: number } | null; afterTax: number | null;
};

const sectionOf = (code: string): PLSection["key"] => (code < "5000" ? "sales" : code < "7000" ? "cos" : "overheads");

/** Depreciation by month: purchases on fixed-asset codes (ex VAT) straight line from the month bought, plus
 *  a year's depreciation on assets held at the start spread over the 12 months. */
export function depreciation(lines: PLLine[], s: Pick<PLSettings, "dates" | "yearEnd" | "depYears" | "depOpening" | "entityId">, part: number | "all" = "all") {
  const months = Array(12).fill(0);
  if (s.depYears > 0) {
    for (const l of lines) {
      if (groupOf(l.nominalCode) !== "fixed" || l.replaced || (part !== "all" && (l.partEntityId ?? s.entityId) !== part)) continue;
      l.amounts.forEach((x, i) => {
        if (!x) return;
        const cost = exVat(l, x) * (l.dir === "out" ? 1 : -1);
        const m0 = monthOfWeek(s.dates[i], s.yearEnd);
        for (let m = m0; m < 12; m++) months[m] += cost / (s.depYears * 12);
      });
    }
  }
  if (s.depOpening && part === "all") for (let m = 0; m < 12; m++) months[m] += s.depOpening / 12;
  return months.map(p2);
}

/** The monthly P&L, for the whole company or one part of it (parts get no tax, stock or debtor changes). */
export function profitAndLoss(lines: PLLine[], s: PLSettings, part: number | "all" = "all"): PL {
  const rows = new Map<string, PLRow>();
  for (const l of lines) {
    if (l.replaced || !isPL(l.nominalCode)) continue;
    if (part !== "all" && (l.partEntityId ?? s.entityId) !== part) continue;
    const row = rows.get(l.nominalCode) ?? { code: l.nominalCode, months: Array(12).fill(0), total: 0, lines: [] as number[] };
    row.lines.push(l.id);
    // income is + for money in; costs are + for money out
    const sign = sectionOf(l.nominalCode) === "sales" ? (l.dir === "in" ? 1 : -1) : (l.dir === "out" ? 1 : -1);
    l.amounts.forEach((x, i) => { if (x) row.months[monthOfWeek(s.dates[i], s.yearEnd)] += sign * exVat(l, x); });
    rows.set(l.nominalCode, row);
  }
  const extras: PL["extras"] = [];
  const last = (v: number) => { const m = Array(12).fill(0); m[11] = p2(v); return m; };
  const dep = depreciation(lines, s, part === "all" ? "all" : part);
  if (dep.some(Boolean)) extras.push({ code: "8000", label: "Depreciation", section: "overheads", months: dep, total: sum(dep) });
  if (part === "all") {
    const st = s.start, ye = s.yearEndTyped;
    if (ye.debtors != null) { const d = p2(ye.debtors - (st.debtors ?? 0)); if (d) extras.push({ code: "1100", label: "Change in money owed to us", section: "sales", months: last(d), total: d }); }
    if (ye.stock != null) { const d = p2(ye.stock - (st.stock ?? 0)); if (d) extras.push({ code: "1001", label: "Change in stock", section: "cos", months: last(-d), total: -d }); }
    if (ye.creditors != null) { const d = p2(ye.creditors - (st.creditors ?? 0)); if (d) extras.push({ code: "2100", label: "Change in money we owe", section: "overheads", months: last(d), total: d }); }
  }
  const sections: PLSection[] = (["sales", "cos", "overheads"] as const).map(key => {
    const rs = [...rows.values()].filter(r => sectionOf(r.code) === key).sort((a, b) => a.code.localeCompare(b.code))
      .map(r => ({ ...r, months: r.months.map(p2), total: sum(r.months) }));
    const months = Array(12).fill(0);
    for (const r of rs) r.months.forEach((x, i) => { months[i] += x; });
    for (const e of extras) if (e.section === key) e.months.forEach((x, i) => { months[i] += x; });
    return { key, rows: rs, months: months.map(p2), total: sum(months) };
  });
  const [sales, cos, over] = sections;
  const gross = sales.months.map((x, i) => p2(x - cos.months[i]));
  const net = gross.map((x, i) => p2(x - over.months[i]));
  const netTotal = sum(net);
  let ct: PL["ct"] = null, afterTax: number | null = null;
  if (part === "all") {
    // taxable profit: add back depreciation; with the Annual Investment Allowance, purchases come off in full
    const capex = lines.filter(l => groupOf(l.nominalCode) === "fixed" && !l.replaced)
      .reduce((t, l) => t + l.amounts.reduce((a, x) => a + exVat(l, x) * (l.dir === "out" ? 1 : -1), 0), 0);
    const taxable = p2(netTotal + sum(dep) - (s.aia ? Math.max(0, capex) : 0));
    // losses brought forward come off a profit; a loss this year adds to what's carried to next year
    const lossIn = Math.max(0, p2(s.lossIn ?? 0));
    const lossUsed = p2(Math.min(lossIn, Math.max(0, taxable)));
    const lossOut = p2(lossIn - lossUsed + Math.max(0, -taxable));
    const tax = corporationTax(p2(taxable - lossUsed), s.associated);
    ct = { taxable, tax, associated: s.associated, lossIn, lossUsed, lossOut };
    afterTax = p2(netTotal - tax);
  }
  return { sections, gross, grossTotal: sum(gross), net, netTotal, extras, ct, afterTax };
}

// ── Balance sheet ──────────────────────────────────────────────────────────
export type BSRow = { group: Group; start: number; end: number; typed?: boolean };
export type BalanceSheet = {
  rows: BSRow[]; cash: { start: number; end: number };
  assets: { start: number; end: number }; liabilities: { start: number; end: number }; net: { start: number; end: number };
  equity: { start: number; end: number }; check: number; profitAfterTax: number;
};

export function balanceSheet(lines: PLLine[], s: PLSettings, pl: PL): BalanceSheet {
  const start: Record<Group, number> = Object.fromEntries(GROUPS.map(g => [g, p2(s.start[g] ?? 0)])) as Record<Group, number>;
  start.vat = p2(s.openingVat);
  const net0 = p2(ASSETS.reduce((t, g) => t + start[g], 0) + s.openingBalance - LIABILITIES.reduce((t, g) => t + start[g], 0));
  start.reserves = p2(net0 - start.capital); // the start always balances: reserves are what's left
  const move: Record<Group, number> = Object.fromEntries(GROUPS.map(g => [g, 0])) as Record<Group, number>;
  for (const l of lines) {
    if (l.replaced) continue;
    const total = l.amounts.reduce((a, x) => a + x, 0);
    if (!total) continue;
    const net = exVat(l, total), vat = total - net;
    // VAT on VAT-able lines is owed (money in) or reclaimable (money out)
    if (l.vat && l.section !== "tax") move.vat += l.dir === "in" ? vat : -vat;
    const g = groupOf(l.nominalCode);
    if (!g) continue; // P&L code: in the profit
    const target: Group = g === "bank" ? "otherAssets" : g;
    const sign = isAsset(target) ? (l.dir === "out" ? 1 : -1) : (l.dir === "in" ? 1 : -1);
    move[target] += sign * net;
  }
  if (s.vatWorked) move.vat -= s.vatPaid;
  const dep = depreciation(lines, s);
  move.fixed -= sum(dep);
  move.ct += pl.ct?.tax ?? 0;
  const profit = pl.afterTax ?? pl.netTotal;
  move.reserves += profit;
  const end: Record<Group, number> = Object.fromEntries(GROUPS.map(g => [g, p2(start[g] + move[g])])) as Record<Group, number>;
  // year-end figures typed for stock / debtors / creditors replace the rolled-on ones (the P&L took the change)
  const typed = new Set<Group>();
  for (const g of ["stock", "debtors", "creditors"] as const) {
    const v = s.yearEndTyped[g];
    if (v != null) { end[g] = p2(v + move[g]); typed.add(g); }
  }
  const tot = (r: Record<Group, number>, gs: Group[]) => p2(gs.reduce((t, g) => t + r[g], 0));
  const assets = { start: p2(tot(start, ASSETS) + s.openingBalance), end: p2(tot(end, ASSETS) + s.closingCash) };
  const liabilities = { start: tot(start, LIABILITIES), end: tot(end, LIABILITIES) };
  const net = { start: p2(assets.start - liabilities.start), end: p2(assets.end - liabilities.end) };
  const equity = { start: p2(start.capital + start.reserves), end: p2(end.capital + end.reserves) };
  return {
    rows: GROUPS.map(g => ({ group: g, start: start[g], end: end[g], ...(typed.has(g) ? { typed: true } : {}) })),
    cash: { start: p2(s.openingBalance), end: p2(s.closingCash) }, assets, liabilities, net, equity,
    check: p2(net.end - equity.end), profitAfterTax: profit,
  };
}

// ── Sage trial balance ─────────────────────────────────────────────────────
/** Read a Sage trial balance (rows with a nominal code, debit and credit) into the starting accounts.
 *  P&L codes still on it (the year not yet closed) go into reserves; bank (12xx) and VAT (22xx) are given
 *  separately, for the version's cash and VAT at the start. */
export function readTrialBalance(rows: (string | number | null | undefined)[][]): { start: Start; bank: number; vat: number; reserves: number; codes: number } | { error: string } {
  const txt = (v: unknown) => String(v ?? "").trim();
  const numOf = (v: unknown) => { const t = txt(v).replace(/[£,\s]/g, ""); if (!t) return 0; const neg = /^\(.*\)$/.test(t); const n = Number(t.replace(/[()]/g, "")); return Number.isFinite(n) ? (neg ? -n : n) : NaN; };
  let dc: [number, number] | null = null;
  const acc: Record<string, number> = {};
  let codes = 0;
  for (const r of rows) {
    const cells = r.map(txt);
    const di = cells.findIndex(c => /^debit$/i.test(c)), ci = cells.findIndex(c => /^credit$/i.test(c));
    if (di >= 0 && ci >= 0) { dc = [di, ci]; continue; }
    const codeAt = cells.findIndex(c => /^\d{4,8}$/.test(c));
    if (codeAt < 0) continue;
    let d: number, c: number;
    if (dc) { d = numOf(r[dc[0]]); c = numOf(r[dc[1]]); }
    else {
      const nums = cells.slice(codeAt + 1).map((x, i) => ({ i, x })).filter(o => o.x === "" || !Number.isNaN(numOf(o.x)));
      const tail = nums.slice(-2);
      if (tail.length < 2) continue;
      d = numOf(tail[0].x); c = numOf(tail[1].x);
    }
    if (Number.isNaN(d) || Number.isNaN(c)) continue;
    acc[cells[codeAt]] = (acc[cells[codeAt]] ?? 0) + d - c;
    codes++;
  }
  if (!codes) return { error: "Couldn't find any nominal codes with debit and credit figures. Export the trial balance from Sage as a CSV." };
  const start: Start = {};
  let bank = 0, vat = 0, plCredit = 0;
  for (const [code, dr] of Object.entries(acc)) {
    const g = groupOf(code);
    if (g === null) { plCredit -= dr; continue; }
    if (g === "bank") { bank += dr; continue; }
    if (g === "vat") { vat -= dr; continue; }
    start[g] = (start[g] ?? 0) + (isAsset(g) ? dr : -dr);
  }
  for (const g of Object.keys(start) as Group[]) start[g] = p2(start[g]!);
  const reserves = p2((start.reserves ?? 0) + plCredit);
  delete start.reserves;
  return { start, bank: p2(bank), vat: p2(vat), reserves, codes };
}
