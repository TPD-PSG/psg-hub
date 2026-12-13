// Finance › Projections (12 Dec 2026): reading a workbook against the Hub (companies, Sage codes, codes
// Finance chose before) and saving it as a new version.
import { prisma } from "@/lib/prisma";
import { bankAccounts } from "@/lib/cashFlow";
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";
import { workbookGrids } from "@/lib/projectionsXlsx";
import {
  defaultPart, guessCompany, matchKey, oldNiRate, readWorkbook, suggestCode, vatFor, versionLabelOf,
  type ReadWorkbook, type Suggestion,
} from "@/lib/projectionsCore";

/** The companies that keep their own books (hold their own bank account), each with its parts. */
// ── Years following on (13 Dec 2026, Toby: "start from the year before") ──
/** A year whose starting figures come from the year before: its cash, VAT owed and balance sheet at the
 *  start are the previous year's newest version's year-end figures, worked out each time it's opened. */
export const FOLLOW = "The year before";
export type YearBefore = { projectionId: number; yearEnd: string; versionId: number; number: number; label: string };
/** A year's main version: the one marked main, or else the newest. versions newest first. */
export function pickMain<T extends { id: number }>(p: { mainVersionId: number | null; versions: T[] }): T | undefined {
  return p.versions.find(v => v.id === p.mainVersionId) ?? p.versions[0];
}
/** The versions to select for pickMain (all, newest first; only what's needed to name them). */
export const MAIN_SELECT = { mainVersionId: true, versions: { orderBy: { number: "desc" as const }, select: { id: true, number: true, label: true } } };

/** The same company's previous year (a year end 300 to 430 days earlier) and its main version, if it has one. */
export async function yearBefore(p: { entityId: number; yearEnd: Date }): Promise<YearBefore | null> {
  const DAY = 86400e3;
  const prev = await prisma.projection.findFirst({
    where: { entityId: p.entityId, yearEnd: { gte: new Date(p.yearEnd.getTime() - 430 * DAY), lte: new Date(p.yearEnd.getTime() - 300 * DAY) } },
    orderBy: { yearEnd: "desc" },
    select: { id: true, yearEnd: true, ...MAIN_SELECT },
  });
  const top = prev ? pickMain(prev) : undefined;
  return prev && top ? { projectionId: prev.id, yearEnd: prev.yearEnd.toISOString().slice(0, 10), versionId: top.id, number: top.number, label: top.label } : null;
}

export async function projectionCompanies() {
  const entities = await prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, shortName: true, bankWithId: true } });
  return bankAccounts(entities).map(b => ({
    id: b.id, name: entities.find(e => e.id === b.id)!.name, label: b.label,
    parts: b.memberIds.map(id => { const e = entities.find(x => x.id === id)!; return { id, name: e.shortName || e.name }; }),
  }));
}

export type ImportChoices = { entityId?: number | null; choices?: Record<string, string>; parts?: Record<string, number> };

export async function planImport(buf: Buffer, fileName: string, opts: ImportChoices) {
  let wb: ReadWorkbook | { error: string };
  try { wb = readWorkbook(await workbookGrids(buf)); } catch { return { error: "Couldn't open that file. Choose the projections workbook saved as .xlsx." }; }
  if ("error" in wb) return wb;
  const [companies, remembered] = await Promise.all([projectionCompanies(), prisma.projectionCodeMatch.findMany()]);
  const rem = new Map(remembered.map(r => [r.key, r.nominalCode]));
  const guessed = guessCompany(wb.company, companies.map(c => ({ id: c.id, name: c.name, shortName: null })));
  const entityId = opts.entityId && companies.some(c => c.id === opts.entityId) ? opts.entityId : guessed;
  const company = companies.find(c => c.id === entityId) ?? null;
  // the company's own Sage list (13 Dec 2026: TWS is its own Sage company)
  const nominals = await nominalList(await bookOfEntity(entityId));
  const codes = new Set(nominals.map(n => n.code));
  const lines = wb.lines.map(l => {
    const s: Suggestion = suggestCode(l, nominals, rem);
    const chosen = opts.choices?.[String(l.row)];
    const code = chosen === "skip" ? null : chosen && codes.has(chosen) ? chosen : s.code;
    const askedPart = opts.parts?.[String(l.row)];
    const part = company ? (askedPart && company.parts.some(p => p.id === askedPart) ? askedPart : defaultPart(code, company.id, company.parts)) : null;
    return { ...l, suggestion: s, code, skip: chosen === "skip", part };
  });
  const yearEnd = new Date(`${wb.yearEnd}T00:00:00Z`);
  const existing = entityId ? await prisma.projection.findUnique({ where: { entityId_yearEnd: { entityId, yearEnd } }, select: { id: true, versions: { select: { number: true, label: true }, orderBy: { number: "asc" } } } }) : null;
  return {
    wb, lines, companies, company, guessed, nominals, existing,
    label: versionLabelOf(fileName), fileName,
    staff: { count: wb.staff.length, oldRate: wb.staff.filter(oldNiRate).length, companies: [...new Set(wb.staff.map(s => s.company?.trim()).filter(Boolean))] as string[] },
  };
}

type Plan = Exclude<Awaited<ReturnType<typeof planImport>>, { error: string }>;

/** What the browser shows before importing: no pay, just counts. */
export function previewOf(p: Plan) {
  return {
    fileName: p.fileName, workbookCompany: p.wb.company, entityId: p.company?.id ?? null, guessedEntityId: p.guessed,
    companies: p.companies, parts: p.company?.parts ?? [],
    yearEnd: p.wb.yearEnd, firstWeek: p.wb.firstWeek, weeks: p.wb.weeks, label: p.label, datesMoved: p.wb.datesMoved ?? null,
    versions: p.existing?.versions ?? [],
    lines: p.lines.map(l => ({ row: l.row, section: l.section, dir: l.dir, label: l.label, workbookCode: l.workbookCode, total: l.total, suggestion: l.suggestion, code: l.code, skip: l.skip, part: l.part })),
    notes: p.wb.notes.length, staff: p.staff,
    nominals: p.nominals.map(n => ({ code: n.code, name: n.name })),
  };
}

const DIRECTOR = /^(chief executive( officer)?|managing director|director)$/i;

/** Save the workbook as the next version of its company's projection for that year. */
export async function applyImport(p: Plan, userId: number) {
  if (!p.company) return { error: "Choose which company this workbook is for" };
  const missing = p.lines.filter(l => !l.skip && !l.code);
  if (missing.length) return { error: `Give these lines a Sage code, or leave them out: ${missing.slice(0, 6).map(l => l.label).join(", ")}${missing.length > 6 ? ` and ${missing.length - 6} more` : ""}` };
  const entityId = p.company.id;
  const yearEnd = new Date(`${p.wb.yearEnd}T00:00:00Z`);
  const allEntities = await prisma.entity.findMany({ select: { id: true, name: true, shortName: true } });
  // a new later year follows on from the year before, when there is one (13 Dec 2026)
  const before = await yearBefore({ entityId, yearEnd });
  const projection = await prisma.projection.upsert({ where: { entityId_yearEnd: { entityId, yearEnd } }, create: { entityId, yearEnd, ...(before ? { startSource: FOLLOW } : {}) }, update: {} });
  const last = await prisma.projectionVersion.findFirst({ where: { projectionId: projection.id }, orderBy: { number: "desc" }, select: { number: true } });
  const number = (last?.number ?? 0) + 1;
  const taken = new Set((p.existing?.versions ?? []).map(v => v.label));
  let label = p.label ?? `V${number}`;
  if (taken.has(label)) label = `${label} (${number})`;
  const kept = p.lines.filter(l => !l.skip);
  const version = await prisma.projectionVersion.create({
    data: {
      projectionId: projection.id, number, label, source: p.fileName.slice(0, 200),
      firstWeek: new Date(`${p.wb.firstWeek}T00:00:00Z`), weeks: p.wb.weeks, weekNotes: JSON.stringify(p.wb.notes), createdById: userId,
      lines: { create: kept.map((l, i) => ({ section: l.section, dir: l.dir, nominalCode: l.code!, name: l.label.slice(0, 200), partEntityId: l.part, vat: vatFor(l.section, l.code!), amounts: JSON.stringify(l.amounts), sortOrder: i })) },
      staff: { create: p.wb.staff.map((s, i) => ({ role: s.role.slice(0, 200), name: s.name?.slice(0, 200) ?? null, company: s.company?.trim().slice(0, 200) ?? null, entityId: guessCompany(s.company, allEntities), office: s.office?.slice(0, 200) ?? null, salary: s.salary, director: DIRECTOR.test(s.role.trim()), months: JSON.stringify(s.months), sortOrder: i })) },
    },
    select: { id: true, label: true },
  });
  // Remember each line's code for the next import
  for (const l of kept) {
    const key = matchKey(l.section, l.label);
    await prisma.projectionCodeMatch.upsert({ where: { key }, create: { key, nominalCode: l.code! }, update: { nominalCode: l.code! } });
  }
  return { projectionId: projection.id, versionId: version.id, label: version.label, lines: kept.length, staff: p.wb.staff.length };
}

