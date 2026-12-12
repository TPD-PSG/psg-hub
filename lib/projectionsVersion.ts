// Finance › Projections stage 2 (13 Dec 2026): loading a version with its worked-out weekly cash, and the
// checks shared by the editing routes.
import { prisma } from "@/lib/prisma";
import { cashGrid, parseRule, type CashLine } from "@/lib/projectionsCash";
import type { Section } from "@/lib/projectionsCore";
import { projectionCompanies } from "@/lib/projectionsData";
import { TYPED_GROUPS, balanceSheet, profitAndLoss, weeksInYear, type PLLine, type PLSettings, type Start, type YearEndTyped } from "@/lib/projectionsPL";

export const parseArr = <T,>(s: string, fallback: T[]): T[] => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : fallback; } catch { return fallback; } };
export const positiveId = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

export async function loadVersion(id: number) {
  return prisma.projectionVersion.findUnique({
    where: { id },
    include: {
      projection: { select: { id: true, entityId: true, yearEnd: true, vatStagger: true, startBalances: true, startSource: true, associated: true, entity: { select: { name: true } } } },
      createdBy: { select: { name: true } },
      lines: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { part: { select: { id: true, name: true, shortName: true } } } },
      staff: { orderBy: { sortOrder: "asc" } },
    },
  });
}
export type LoadedVersion = NonNullable<Awaited<ReturnType<typeof loadVersion>>>;

export const cashLinesOf = (v: Pick<LoadedVersion, "lines">): CashLine[] =>
  v.lines.map(l => ({ id: l.id, section: l.section as Section, dir: l.dir === "in" ? "in" : "out", nominalCode: l.nominalCode, vat: l.vat, rule: l.rule, ruleData: l.ruleData, amounts: parseArr<number>(l.amounts, []) }));

export const settingsOf = (v: Pick<LoadedVersion, "firstWeek" | "weeks" | "openingBalance" | "openingVat" | "vatWorked" | "projection">) => ({
  firstWeek: v.firstWeek.toISOString().slice(0, 10), weeks: v.weeks, openingBalance: v.openingBalance, openingVat: v.openingVat,
  vatWorked: v.vatWorked, vatStagger: v.projection.vatStagger,
});

export const gridOf = (v: LoadedVersion) => cashGrid(settingsOf(v), cashLinesOf(v));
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
