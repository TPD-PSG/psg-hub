// Sage nominal codes (7 Dec 2026): the list Finance keeps, each expense category's default code, and the checks
// the expense, invoice and supplier routes use. The list starts as PSG's Sage 50 list the first time it's read.
// One list per Sage company (13 Dec 2026): PSG's, and TWS's (its own Sage company). TWS's starts as a copy of
// PSG's until Finance load TWS's own list from Sage.
import { prisma } from "@/lib/prisma";
import { CATEGORY_NOMINAL_DEFAULTS, PSG_NOMINALS, readNominal, type Book, type Nominal } from "@/lib/nominalCore";

const CAT_PREFIX = (book: Book) => (book === "tws" ? "nominal.tws.category." : "nominal.category.");
const CAT_KEY = (cat: string, book: Book) => `${CAT_PREFIX(book)}${cat}`;

/** Which Sage company a Hub company's books are in. No company = PSG's. */
export async function bookOfEntity(entityId: number | null | undefined): Promise<Book> {
  if (!entityId) return "psg";
  const e = await prisma.entity.findUnique({ where: { id: entityId }, select: { sageBook: true } });
  return e?.sageBook === "tws" ? "tws" : "psg";
}

/** A production's or job's book: its company's. */
export async function bookOfProduction(productionId: number | null | undefined): Promise<Book> {
  if (!productionId) return "psg";
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { entityId: true } });
  return bookOfEntity(p?.entityId);
}

/** Every code's name across both lists, the company's own first (for views that mix companies). */
export async function nominalNames(first: Book = "psg"): Promise<Map<string, string>> {
  const other: Book = first === "psg" ? "tws" : "psg";
  const [a, b] = [await nominalList(first, true), await nominalList(other, true)];
  return new Map([...b, ...a].map(n => [n.code, n.name]));
}

async function fill(book: Book) {
  if ((await prisma.nominalCode.count({ where: { book } })) > 0) return;
  // TWS's list starts as PSG's; two first reads at once: the second one's rows already exist, so skip them
  const start = book === "tws" ? (await nominalList("psg", true)) : PSG_NOMINALS;
  for (const n of start) await prisma.nominalCode.upsert({ where: { book_code: { book, code: n.code } }, create: { book, code: n.code, name: n.name, active: n.active ?? true }, update: {} });
}

/** A Sage company's nominal list, oldest code first. Filled the first time it's read. */
export async function nominalList(book: Book = "psg", includeHidden = false): Promise<Nominal[]> {
  await fill(book);
  return prisma.nominalCode.findMany({ where: { book, ...(includeHidden ? {} : { active: true }) }, orderBy: { code: "asc" }, select: { code: true, name: true, active: true } });
}

/** Each expense category's default code: Finance's setting, else the agreed default. */
export async function categoryNominals(book: Book = "psg"): Promise<Record<string, string>> {
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: CAT_PREFIX(book) } } });
  const out = { ...CATEGORY_NOMINAL_DEFAULTS };
  for (const r of rows) if (r.value) out[r.key.slice(CAT_PREFIX(book).length)] = r.value;
  return out;
}
export async function saveCategoryNominal(cat: string, code: string | null, book: Book = "psg") {
  const key = CAT_KEY(cat, book);
  if (!code) await prisma.setting.deleteMany({ where: { key } });
  else await prisma.setting.upsert({ where: { key }, create: { key, value: code }, update: { value: code } });
}

/**
 * A code sent from a form, checked against the company's list. undefined = not sent (leave it); null = cleared.
 * A code that's been hidden can still be kept on something already coded to it, but not newly chosen.
 */
export async function checkNominal(v: unknown, keep?: string | null, book: Book = "psg"): Promise<{ code: string | null | undefined } | { error: string }> {
  if (v === undefined) return { code: undefined };
  const r = readNominal(v);
  if (r && typeof r === "object") return r;
  if (r === null) return { code: null };
  if (r === keep) return { code: r };
  await fill(book);
  const m = await prisma.nominalCode.findUnique({ where: { book_code: { book, code: r } } });
  const whose = book === "tws" ? "TWS's" : "PSG's";
  if (!m) return { error: `${r} isn't on ${whose} nominal list: add it in Finance › Invoice settings first` };
  if (!m.active) return { error: `${r} ${m.name} is hidden on ${whose} nominal list` };
  return { code: r };
}

/** Checks an invoice's code and its lines' codes against the list. Codes already on it may stay even if hidden. */
export async function checkInvoiceCodes(body: { nominalCode?: unknown }, lines: { nominalCode?: string | null }[] | null, had: (string | null)[] = [], book: Book = "psg") {
  const top = await checkNominal(body.nominalCode, had.find(c => c === body.nominalCode) ?? null, book);
  if ("error" in top) return top;
  for (const l of lines ?? []) {
    if (!l.nominalCode) continue;
    const c = await checkNominal(l.nominalCode, had.includes(l.nominalCode) ? l.nominalCode : null, book);
    if ("error" in c) return c;
  }
  return { code: top.code };
}

/**
 * Loads a company's list from Sage (13 Dec 2026): codes in the file are added or renamed and shown; codes
 * not in it are hidden (never deleted, so anything coded to them keeps its code).
 */
export async function loadNominalList(book: Book, codes: Nominal[]) {
  await fill(book);
  const had = await prisma.nominalCode.findMany({ where: { book }, select: { code: true, name: true, active: true } });
  const inFile = new Set(codes.map(c => c.code));
  let added = 0, renamed = 0, hidden = 0;
  await prisma.$transaction(async tx => {
    for (const c of codes) {
      const h = had.find(x => x.code === c.code);
      if (!h) { added++; await tx.nominalCode.create({ data: { book, code: c.code, name: c.name, active: true } }); }
      else if (h.name !== c.name || !h.active) { if (h.name !== c.name) renamed++; await tx.nominalCode.update({ where: { book_code: { book, code: c.code } }, data: { name: c.name, active: true } }); }
    }
    for (const h of had) if (h.active && !inFile.has(h.code)) { hidden++; await tx.nominalCode.update({ where: { book_code: { book, code: h.code } }, data: { active: false } }); }
  });
  return { added, renamed, hidden, total: codes.length };
}

/** A supplier's default code in a company's Sage: PSG's defaultNominal, TWS's twsDefaultNominal (13 Dec 2026). */
export async function supplierNominal(supplierId: number | null | undefined, book: Book): Promise<string | null> {
  if (!supplierId) return null;
  const s = await prisma.supplier.findUnique({ where: { id: supplierId }, select: { defaultNominal: true, twsDefaultNominal: true } });
  return (book === "tws" ? s?.twsDefaultNominal : s?.defaultNominal) ?? null;
}
