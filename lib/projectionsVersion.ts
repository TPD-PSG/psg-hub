// Finance › Projections stage 2 (13 Dec 2026): loading a version with its worked-out weekly cash, and the
// checks shared by the editing routes.
import { prisma } from "@/lib/prisma";
import { cashGrid, parseRule, type CashLine } from "@/lib/projectionsCash";
import type { Section } from "@/lib/projectionsCore";

export const parseArr = <T,>(s: string, fallback: T[]): T[] => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : fallback; } catch { return fallback; } };
export const positiveId = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

export async function loadVersion(id: number) {
  return prisma.projectionVersion.findUnique({
    where: { id },
    include: {
      projection: { select: { id: true, entityId: true, yearEnd: true, vatStagger: true, entity: { select: { name: true } } } },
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
