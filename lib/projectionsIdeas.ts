// Finance › Projections stage 6 (13 Dec 2026): purchase tests, with no database. "What if we buy …": a
// price before VAT, paid all at once, as a deposit then the balance, or on finance (a deposit, then £Y a
// month for N months); VAT at 20% on top, paid with each payment (on finance, all of it with the deposit)
// and, when ticked, claimed back with the next VAT quarter (paid a month and 7 days after it ends, as the
// version's own VAT). An idea becomes extra cash lines for the test; the version itself isn't changed
// until "Add to the projection", which turns it into ordinary lines.
import type { Section } from "@/lib/projectionsCore";
import { quarterEnd, repeatAmounts, vatDue, type CashLine } from "./projectionsCash.ts";

const DAY = 86400e3;
const p2 = (n: number) => Math.round(n * 100) / 100;
const utc = (s: string) => new Date(`${s}T00:00:00Z`).getTime();

export const WAYS = ["once", "deposit", "finance"] as const;
export type Way = (typeof WAYS)[number];
export type Idea = {
  id: number; name: string; nominalCode: string; partEntityId: number | null; price: number; vat: boolean; vatBack: boolean; way: Way;
  week: number; depositPct: number | null; balanceWeek: number | null; deposit: number | null; monthly: number | null; months: number | null; firstPayWeek: number | null; depYears: number;
};
export type IdeaData = Omit<Idea, "id" | "nominalCode" | "partEntityId">;

const numOr = (v: unknown) => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : NaN; };

/** Check an idea sent from the page (not its Sage code or part, which need the database). */
export function checkIdea(b: Record<string, unknown>, weeks: number): { data: IdeaData } | { error: string } {
  const name = String(b.name ?? "").trim().slice(0, 80);
  if (!name) return { error: "Give the idea a name, like \"New van\"" };
  const price = numOr(b.price);
  if (price == null || !(price > 0) || price > 1e9) return { error: "Give the price before VAT" };
  const way = WAYS.includes(b.way as Way) ? (b.way as Way) : null;
  if (!way) return { error: "Choose how it's paid: all at once, deposit then balance, or on finance" };
  const wk = (v: unknown, what: string): { error: string } | { n: number } => { const n = numOr(v); return n == null || !Number.isInteger(n) || n < 0 || n >= weeks ? { error: `Choose ${what}` } : { n }; };
  const w = wk(b.week, "the week it's bought");
  if ("error" in w) return { error: w.error };
  const depYears = numOr(b.depYears) ?? 0;
  if (!Number.isInteger(depYears) || depYears < 0 || depYears > 50) return { error: "Depreciate over 0 (not shown) to 50 years" };
  const data: IdeaData = { name, price: p2(price), vat: b.vat !== false, vatBack: b.vatBack !== false, way, week: w.n, depositPct: null, balanceWeek: null, deposit: null, monthly: null, months: null, firstPayWeek: null, depYears };
  if (way === "deposit") {
    const pct = numOr(b.depositPct);
    if (pct == null || Number.isNaN(pct) || pct <= 0 || pct >= 100) return { error: "Give the deposit as a percentage between 0 and 100" };
    const bw = wk(b.balanceWeek, "the week the balance is paid");
    if ("error" in bw) return { error: bw.error };
    if (bw.n < w.n) return { error: "The balance can't be paid before the deposit" };
    Object.assign(data, { depositPct: p2(pct), balanceWeek: bw.n });
  }
  if (way === "finance") {
    const dep = numOr(b.deposit), monthly = numOr(b.monthly), months = numOr(b.months);
    if (dep == null || Number.isNaN(dep) || dep < 0 || dep > price) return { error: "Give the deposit before VAT (£0 up to the price)" };
    if (monthly == null || Number.isNaN(monthly) || monthly <= 0 || monthly > 1e8) return { error: "Give the monthly payment" };
    if (months == null || !Number.isInteger(months) || months < 1 || months > 120) return { error: "Give the number of monthly payments (1 to 120)" };
    const fw = wk(b.firstPayWeek, "the week of the first monthly payment");
    if ("error" in fw) return { error: fw.error };
    if (fw.n < w.n) return { error: "The first monthly payment can't be before it's bought" };
    Object.assign(data, { deposit: p2(dep), monthly: p2(monthly), months, firstPayWeek: fw.n });
  }
  return { data };
}

/** The payments an idea makes: before VAT by week (purchase and monthly finance kept apart), the VAT paid,
 *  the VAT back, and what falls after the year. */
export function ideaPayments(i: Idea, dates: string[], stagger: number) {
  const zero = () => dates.map(() => 0);
  const buy = zero(), finance = zero(), vat = zero(), back = zero();
  let afterYear = 0, financePaid = 0;
  const vatOn = (net: number, w: number) => {
    if (!i.vat) return;
    const v = p2(net * 0.2);
    vat[w] = p2(vat[w] + v);
    if (!i.vatBack) return;
    const due = vatDue(quarterEnd(dates[w], stagger));
    const bw = Math.floor((utc(due) - utc(dates[0])) / (7 * DAY));
    if (bw < dates.length) back[bw] = p2(back[bw] - v); else afterYear = p2(afterYear - v);
  };
  if (i.way === "once") { buy[i.week] = i.price; vatOn(i.price, i.week); }
  else if (i.way === "deposit") {
    const dep = p2(i.price * (i.depositPct ?? 0) / 100), rest = p2(i.price - dep);
    buy[i.week] = dep; vatOn(dep, i.week);
    const bw = i.balanceWeek ?? i.week;
    buy[bw] = p2(buy[bw] + rest); vatOn(rest, bw);
  } else {
    buy[i.week] = i.deposit ?? 0;
    vatOn(i.price, i.week); // on finance the VAT on the whole price goes with the deposit
    const monthly = repeatAmounts({ amount: i.monthly ?? 0, every: "month", from: i.firstPayWeek ?? i.week, to: null }, dates);
    let left = i.months ?? 0;
    monthly.forEach((x, w) => { if (x && left > 0) { finance[w] = x; left--; financePaid++; } });
    afterYear = p2(afterYear + left * (i.monthly ?? 0));
  }
  const interest = i.way === "finance" ? p2((i.deposit ?? 0) + (i.monthly ?? 0) * (i.months ?? 0) - i.price) : 0;
  const sum = (a: number[]) => p2(a.reduce((x, y) => x + y, 0));
  return { buy, finance, vat, back, afterYear, interest, financePaid, inYear: p2(sum(buy) + sum(finance) + sum(vat) + sum(back)) };
}

/** An idea as extra cash lines for a test (negative ids; VAT handled here, so they never touch the
 *  version's worked-out VAT). */
export function ideaLines(i: Idea, dates: string[], stagger: number, idBase: number): CashLine[] {
  const p = ideaPayments(i, dates, stagger);
  const mk = (n: number, section: Section, code: string, amounts: number[]): CashLine => ({ id: idBase - n, section, dir: "out", nominalCode: code, vat: false, rule: "typed", ruleData: null, amounts, partEntityId: i.partEntityId });
  return [mk(0, "investment", i.nominalCode, p.buy), mk(1, "debt", "2310", p.finance), mk(2, "tax", "2201", p.vat), mk(3, "tax", "2201", p.back)];
}

/** Depreciation for the rest of the year it's bought in (from its month, straight line), for the P&L note. */
export function depreciationThisYear(i: Idea, dates: string[], yearEnd: string): number {
  if (!i.depYears) return 0;
  const bought = new Date(utc(dates[i.week]) + 4 * DAY), end = new Date(utc(yearEnd));
  const months = (end.getUTCFullYear() - bought.getUTCFullYear()) * 12 + end.getUTCMonth() - bought.getUTCMonth() + 1;
  return p2(i.price / (i.depYears * 12) * Math.max(0, Math.min(12, months)));
}

/** The lines "Add to the projection" makes. With the version's VAT worked out, its VAT engine claims the
 *  VAT back (the purchase line includes VAT); otherwise the VAT back is its own typed VAT line. */
export function linesToAdd(i: Idea, dates: string[], stagger: number, vatWorked: boolean, hpCode: string) {
  const p = ideaPayments(i, dates, stagger);
  const reclaim = i.vat && i.vatBack;
  const gross = dates.map((_, w) => p2(p.buy[w] + p.vat[w]));
  const out: { section: Section; dir: "in" | "out"; nominalCode: string; name: string; vat: boolean; amounts: number[] }[] = [];
  if (i.way === "finance") {
    // the whole purchase (with its VAT) goes out and the finance comes in, so the cash is deposit + VAT
    const buy = dates.map((_, w) => (w === i.week ? p2(i.price + (i.vat ? i.price * 0.2 : 0)) : 0));
    out.push({ section: "investment", dir: "out", nominalCode: i.nominalCode, name: i.name, vat: reclaim && vatWorked, amounts: buy });
    out.push({ section: "other_in", dir: "in", nominalCode: hpCode, name: `${i.name}: finance`, vat: false, amounts: dates.map((_, w) => (w === i.week ? p2(i.price - (i.deposit ?? 0)) : 0)) });
    out.push({ section: "debt", dir: "out", nominalCode: hpCode, name: `${i.name}: finance payments`, vat: false, amounts: p.finance });
  } else out.push({ section: "investment", dir: "out", nominalCode: i.nominalCode, name: i.name, vat: reclaim && vatWorked, amounts: gross });
  if (reclaim && !vatWorked && p.back.some(Boolean)) out.push({ section: "tax", dir: "out", nominalCode: "2202", name: `VAT back on ${i.name}`, vat: false, amounts: p.back });
  return out;
}
