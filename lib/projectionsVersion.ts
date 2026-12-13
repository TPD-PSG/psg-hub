// Finance › Projections stage 2 (13 Dec 2026): loading a version with its worked-out weekly cash, and the
// checks shared by the editing routes.
import { prisma } from "@/lib/prisma";
import { cashGrid, parseRule, weekDates, type CashLine, type StaffWeeks } from "@/lib/projectionsCash";
import { ratesOf, staffCalc, staffWeekly, type StaffRow } from "@/lib/projectionsStaff";
import { WAYS, depreciationThisYear, ideaLines, ideaPayments, type Idea } from "@/lib/projectionsIdeas";
import type { Section } from "@/lib/projectionsCore";
import { FOLLOW, projectionCompanies, yearBefore, type YearBefore } from "@/lib/projectionsData";
import { TYPED_GROUPS, balanceSheet, profitAndLoss, weeksInYear, type PLLine, type PLSettings, type Start, type YearEndTyped } from "@/lib/projectionsPL";

export const parseArr = <T,>(s: string, fallback: T[]): T[] => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : fallback; } catch { return fallback; } };
export const positiveId = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

async function loadRaw(id: number) {
  const v = await prisma.projectionVersion.findUnique({
    where: { id },
    include: {
      projection: { select: { id: true, entityId: true, yearEnd: true, vatStagger: true, startBalances: true, startSource: true, associated: true, staffRates: true, eaClaim: true, sageActuals: true, entity: { select: { name: true } } } },
      createdBy: { select: { name: true } },
      lines: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { part: { select: { id: true, name: true, shortName: true } } } },
      staff: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      ideas: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
    },
  });
  if (!v) return null;
  // stage 4: which company each person's employer keeps its books with (a part counts in its company)
  const ids = [...new Set(v.staff.map(s => s.entityId).filter((x): x is number => x != null))];
  const ents = ids.length ? await prisma.entity.findMany({ where: { id: { in: ids } }, select: { id: true, bankWithId: true } }) : [];
  const staffCompanyOf: Record<number, number> = Object.fromEntries(ents.map(e => [e.id, e.bankWithId ?? e.id]));
  return { ...v, staffCompanyOf };
}
/** Following on from the year before: which year and version, and the figures it gives this year's start. */
export type FollowOn = YearBefore & { cash: number; vat: number };
export type LoadedVersion = NonNullable<Awaited<ReturnType<typeof loadRaw>>> & {
  /** set when this year follows on from the year before (its start figures replaced by that year's end) */
  followsOn: FollowOn | null;
  /** following on was chosen, but the year before (or its versions) has gone: the typed figures are used */
  followMissing: boolean;
};

/** A version with everything worked out from. A year that follows on from the year before takes that year's
 *  newest version's year-end cash, VAT owed and balance sheet as its start (each time, so it keeps up). */
export async function loadVersion(id: number, depth = 0): Promise<LoadedVersion | null> {
  const v = await loadRaw(id);
  if (!v) return null;
  if (v.projection.startSource !== FOLLOW) return { ...v, followsOn: null, followMissing: false };
  const before = depth < 6 ? await yearBefore(v.projection) : null;
  const pv = before ? await loadVersion(before.versionId, depth + 1) : null;
  if (!before || !pv) return { ...v, followsOn: null, followMissing: true };
  const { bs } = await accountsOf(pv);
  const end = Object.fromEntries(bs.rows.map(r => [r.group, r.end]));
  const start = Object.fromEntries(TYPED_GROUPS.map(g => [g, end[g] ?? 0]));
  const vat = end.vat ?? 0;
  return {
    ...v, openingBalance: bs.cash.end, openingVat: vat,
    projection: { ...v.projection, startBalances: JSON.stringify(start) },
    followsOn: { ...before, cash: bs.cash.end, vat }, followMissing: false,
  };
}

export const cashLinesOf = (v: Pick<LoadedVersion, "lines">): CashLine[] =>
  v.lines.map(l => ({ id: l.id, section: l.section as Section, dir: l.dir === "in" ? "in" : "out", nominalCode: l.nominalCode, vat: l.vat, rule: l.rule, ruleData: l.ruleData, amounts: parseArr<number>(l.amounts, []), partEntityId: l.partEntityId }));

export const settingsOf = (v: Pick<LoadedVersion, "firstWeek" | "weeks" | "openingBalance" | "openingVat" | "vatWorked" | "projection">) => ({
  firstWeek: v.firstWeek.toISOString().slice(0, 10), weeks: v.weeks, openingBalance: v.openingBalance, openingVat: v.openingVat,
  vatWorked: v.vatWorked, vatStagger: v.projection.vatStagger,
});

// ── stage 4 (13 Dec 2026): the staff plan ──
export function staffRowsOf(v: Pick<LoadedVersion, "staff" | "staffCompanyOf" | "projection">): StaffRow[] {
  const own = v.projection.entityId;
  return v.staff.map(s => ({
    id: s.id, salary: s.salary, director: s.director, months: parseArr<boolean>(s.months, []), niOverride: s.niOverride, pensionOverride: s.pensionOverride, reviewed: s.reviewedSalary,
    entityId: s.entityId, counted: s.entityId == null || s.entityId === own || v.staffCompanyOf[s.entityId] === own,
  }));
}
export const staffCalcOf = (v: Pick<LoadedVersion, "staff" | "staffCompanyOf" | "projection">) =>
  staffCalc(staffRowsOf(v), ratesOf(v.projection.staffRates), v.projection.eaClaim);

export function gridOf(v: LoadedVersion, calc = staffCalcOf(v), extra: CashLine[] = []) {
  const s = settingsOf(v);
  const dates = weekDates(s.firstWeek, s.weeks);
  const yearEnd = v.projection.yearEnd.toISOString().slice(0, 10);
  const own = v.projection.entityId;
  const entityOf = new Map(v.staff.map(p => [p.id, p.entityId ?? own]));
  const staff: StaffWeeks = (line, rule) =>
    staffWeekly(calc, rule, dates, yearEnd, p => rule.who === "all" || entityOf.get(p.id) === (line.partEntityId ?? own));
  return cashGrid(s, [...cashLinesOf(v), ...extra], staff);
}

// ── stage 6 (13 Dec 2026): purchase tests ──
export type IdeaRow = Idea & { on: boolean; appliedAt: Date | null; sortOrder: number };
export const ideaOf = (r: { id: number; name: string; nominalCode: string; partEntityId: number | null; price: number; vat: boolean; vatBack: boolean; way: string; week: number; depositPct: number | null; balanceWeek: number | null; deposit: number | null; monthly: number | null; months: number | null; firstPayWeek: number | null; depYears: number }): Idea =>
  ({ ...r, way: (WAYS as readonly string[]).includes(r.way) ? (r.way as Idea["way"]) : "once" });

/** The version as it is, with the ideas that are switched on (and a quick-test idea), and each idea alone. */
export function ideasTest(v: LoadedVersion, ideas: Idea[], on: Set<number>, quick: Idea | null = null) {
  const calc = staffCalcOf(v);
  const dates = gridOf(v, calc).dates;
  const stagger = v.projection.vatStagger;
  const yearEnd = v.projection.yearEnd.toISOString().slice(0, 10);
  const linesOf = (i: Idea, n: number) => ideaLines(i, dates, stagger, -10 * (n + 1));
  const sum = (g: ReturnType<typeof gridOf>) => ({ closing: g.closing, lowest: g.lowest, yearEnd: g.yearEnd });
  const base = gridOf(v, calc);
  const chosen = ideas.filter(i => on.has(i.id));
  const withIdeas = gridOf(v, calc, [...chosen, ...(quick ? [quick] : [])].flatMap((i, n) => linesOf(i, n)));
  const each = ideas.map((i, n) => {
    const g = gridOf(v, calc, linesOf(i, n));
    const pay = ideaPayments(i, dates, stagger);
    return { id: i.id, lowest: g.lowest, yearEnd: g.yearEnd, inYear: pay.inYear, afterYear: pay.afterYear, interest: pay.interest, depreciation: depreciationThisYear(i, dates, yearEnd) };
  });
  const q = quick ? (() => { const pay = ideaPayments(quick, dates, stagger); const g = gridOf(v, calc, linesOf(quick, 99)); return { lowest: g.lowest, yearEnd: g.yearEnd, inYear: pay.inYear, afterYear: pay.afterYear, interest: pay.interest, depreciation: depreciationThisYear(quick, dates, yearEnd) }; })() : null;
  return { dates, base: sum(base), with: sum(withIdeas), each, quick: q, warnBelow: v.warnBelow };
}
export const ruleOf = (l: { rule: string; ruleData: string | null }) => parseRule(l.rule, l.ruleData);

// ── stage 3 (13 Dec 2026): the monthly P&L (whole company and each part) and the balance sheet ──
const parseObj = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function startOf(v: Pick<LoadedVersion, "projection">): Start {
  const raw = parseObj(v.projection.startBalances);
  return Object.fromEntries(TYPED_GROUPS.map(g => [g, numOrNull(raw[g]) ?? 0])) as Start;
}
export function yearEndTypedOf(v: Pick<LoadedVersion, "yearEndTyped">): YearEndTyped {
  const raw = parseObj(v.yearEndTyped);
  return { stock: numOrNull(raw.stock), debtors: numOrNull(raw.debtors), creditors: numOrNull(raw.creditors) };
}

export async function accountsOf(v: LoadedVersion, grid = gridOf(v)) {
  const companies = await projectionCompanies();
  const associatedDefault = Math.max(0, companies.length - 1);
  const associated = v.projection.associated ?? associatedDefault;
  const yearEnd = v.projection.yearEnd.toISOString().slice(0, 10);
  // only the weeks up to the year end (a 53rd week is next year's): cash, VAT paid and lines all cut to them
  const inYear = weeksInYear(grid.dates, yearEnd);
  const pick = (a: number[]) => inYear.map(i => a[i] ?? 0);
  const lastIn = inYear.at(-1);
  const amounts = new Map(grid.lines.map(l => [l.id, l]));
  const lines: PLLine[] = v.lines.map(l => ({
    id: l.id, section: l.section as Section, dir: l.dir === "in" ? "in" : "out", nominalCode: l.nominalCode, vat: l.vat,
    partEntityId: l.partEntityId, amounts: pick(amounts.get(l.id)?.amounts ?? []), replaced: amounts.get(l.id)?.replaced ?? false,
  }));
  const s: PLSettings = {
    dates: inYear.map(i => grid.dates[i]), yearEnd, entityId: v.projection.entityId,
    openingBalance: v.openingBalance, openingVat: v.openingVat, vatWorked: v.vatWorked,
    vatPaid: grid.vat ? Math.round(pick(grid.vat.amounts).reduce((x, y) => x + y, 0) * 100) / 100 : 0,
    closingCash: lastIn == null ? v.openingBalance : grid.closing[lastIn],
    start: startOf(v), yearEndTyped: yearEndTypedOf(v), depYears: v.depYears, depOpening: v.depOpening, aia: v.aia, associated,
  };
  const all = profitAndLoss(lines, s);
  const parts = companies.find(c => c.id === v.projection.entityId)?.parts ?? [];
  const byPart = parts.length > 1 ? Object.fromEntries(parts.map(p => [p.id, profitAndLoss(lines, s, p.id)])) : {};
  return {
    pl: { all, parts: byPart }, bs: balanceSheet(lines, s, all),
    yearWeeks: { count: inYear.length, left: grid.dates.length - inYear.length, lastWeek: lastIn == null ? null : grid.dates[lastIn] },
    plSettings: { start: s.start, startSource: v.projection.startSource, associated, associatedDefault, associatedTyped: v.projection.associated != null, yearEndTyped: s.yearEndTyped, depYears: v.depYears, depOpening: v.depOpening, aia: v.aia },
  };
}
