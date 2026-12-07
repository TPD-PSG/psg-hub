// Sage nominal codes (7 Dec 2026): the list Finance keeps, each expense category's default code, and the checks
// the expense, invoice and supplier routes use. The list starts as PSG's Sage 50 list the first time it's read.
import { prisma } from "@/lib/prisma";
import { CATEGORY_NOMINAL_DEFAULTS, PSG_NOMINALS, readNominal, type Nominal } from "@/lib/nominalCore";

const CAT_KEY = (cat: string) => `nominal.category.${cat}`;

/** The nominal list, oldest code first. Filled from PSG's Sage list if it's empty. */
export async function nominalList(includeHidden = false): Promise<Nominal[]> {
  if ((await prisma.nominalCode.count()) === 0) {
    // two first reads at once: the second one's rows already exist, so skip them
    for (const n of PSG_NOMINALS) await prisma.nominalCode.upsert({ where: { code: n.code }, create: n, update: {} });
  }
  const rows = await prisma.nominalCode.findMany({ where: includeHidden ? {} : { active: true }, orderBy: { code: "asc" }, select: { code: true, name: true, active: true } });
  return rows;
}

/** Each expense category's default code: Finance's setting, else the agreed default. */
export async function categoryNominals(): Promise<Record<string, string>> {
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: "nominal.category." } } });
  const out = { ...CATEGORY_NOMINAL_DEFAULTS };
  for (const r of rows) if (r.value) out[r.key.slice("nominal.category.".length)] = r.value;
  return out;
}
export async function saveCategoryNominal(cat: string, code: string | null) {
  const key = CAT_KEY(cat);
  if (!code) await prisma.setting.deleteMany({ where: { key } });
  else await prisma.setting.upsert({ where: { key }, create: { key, value: code }, update: { value: code } });
}

/**
 * A code sent from a form, checked against the list. undefined = not sent (leave it); null = cleared.
 * A code that's been hidden can still be kept on something already coded to it, but not newly chosen.
 */
export async function checkNominal(v: unknown, keep?: string | null): Promise<{ code: string | null | undefined } | { error: string }> {
  if (v === undefined) return { code: undefined };
  const r = readNominal(v);
  if (r && typeof r === "object") return r;
  if (r === null) return { code: null };
  if (r === keep) return { code: r };
  const n = await prisma.nominalCode.findUnique({ where: { code: r } });
  if (!n && (await prisma.nominalCode.count()) === 0) await nominalList(); // not filled yet
  const m = n ?? await prisma.nominalCode.findUnique({ where: { code: r } });
  if (!m) return { error: `${r} isn't on the nominal list: add it in Finance › Invoice settings first` };
  if (!m.active) return { error: `${r} ${m.name} is hidden on the nominal list` };
  return { code: r };
}

/** Checks an invoice's code and its lines' codes against the list. Codes already on it may stay even if hidden. */
export async function checkInvoiceCodes(body: { nominalCode?: unknown }, lines: { nominalCode?: string | null }[] | null, had: (string | null)[] = []) {
  const top = await checkNominal(body.nominalCode, had.find(c => c === body.nominalCode) ?? null);
  if ("error" in top) return top;
  for (const l of lines ?? []) {
    if (!l.nominalCode) continue;
    const c = await checkNominal(l.nominalCode, had.includes(l.nominalCode) ? l.nominalCode : null);
    if ("error" in c) return c;
  }
  return { code: top.code };
}
