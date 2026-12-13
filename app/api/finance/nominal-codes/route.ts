// Sage nominal codes (7 Dec 2026). GET: the list and each expense category's default code, for anyone who can
// see Finance (the expense form picks from it). PUT: Finance editors rename, hide or add codes, and change a
// category's default. POST: Finance editors load a list exported from Sage. One list per Sage company
// (13 Dec 2026): ?book=tws (or { book: "tws" }) for TWS's, else PSG's; ?entityId= or ?productionId= picks
// that company's (or show's company's).
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { prisma } from "@/lib/prisma";
import { BOOKS, goodNominalCode, parseSageNominalList, readBook, type Book } from "@/lib/nominalCore";
import { bookOfEntity, bookOfProduction, categoryNominals, checkNominal, loadNominalList, nominalList, saveCategoryNominal } from "@/lib/nominalCodes";
import { EXPENSE_CATEGORIES } from "@/app/finance/financeTypes";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await auth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const q = req.nextUrl.searchParams;
  const all = q.get("all") === "1";
  const book: Book = q.get("entityId") ? await bookOfEntity(Number(q.get("entityId")))
    : q.get("productionId") ? await bookOfProduction(Number(q.get("productionId"))) : readBook(q.get("book"));
  return NextResponse.json({ book, codes: await nominalList(book, all), categories: await categoryNominals(book), ...(all ? { books: await whoUses() } : {}) });
}

/** Which companies keep their books in each Sage company, for the settings page. */
async function whoUses() {
  const es = await prisma.entity.findMany({ where: { archived: false }, select: { name: true, shortName: true, sageBook: true }, orderBy: { sortOrder: "asc" } });
  return BOOKS.map(b => ({ ...b, companies: es.filter(e => readBook(e.sageBook) === b.key).map(e => e.shortName || e.name) }));
}

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { book?: unknown; text?: unknown };
  const book = readBook(b.book);
  const text = typeof b.text === "string" ? b.text.slice(0, 500_000) : "";
  const codes = parseSageNominalList(text);
  if (codes.length < 10) return NextResponse.json({ error: "That doesn't look like a Sage nominal list: it needs a code and a name on each line, like 4000 Production Management" }, { status: 400 });
  const r = await loadNominalList(book, codes);
  return NextResponse.json({ ...r, book, codes: await nominalList(book, true), categories: await categoryNominals(book) });
}

export async function PUT(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { codes?: unknown; categories?: unknown; book?: unknown };
  const book = readBook(b.book);
  await nominalList(book); // fill it first, so an edit never lands on an empty list
  if (Array.isArray(b.codes)) {
    for (const raw of b.codes as { code?: unknown; name?: unknown; active?: unknown }[]) {
      const code = String(raw?.code ?? "").trim();
      if (!goodNominalCode(code)) return NextResponse.json({ error: `"${code}" isn't a nominal code: 4 to 8 numbers, like 7400` }, { status: 400 });
      const name = raw.name === undefined ? undefined : String(raw.name).trim().slice(0, 80);
      if (name !== undefined && !name) return NextResponse.json({ error: `Give ${code} a name` }, { status: 400 });
      const active = raw.active === undefined ? undefined : raw.active === true;
      const had = await prisma.nominalCode.findUnique({ where: { book_code: { book, code } } });
      if (!had && !name) return NextResponse.json({ error: `Give ${code} a name` }, { status: 400 });
      if (had) await prisma.nominalCode.update({ where: { book_code: { book, code } }, data: { ...(name !== undefined ? { name } : {}), ...(active !== undefined ? { active } : {}) } });
      else await prisma.nominalCode.create({ data: { book, code, name: name!, active: active ?? true } });
    }
  }
  if (b.categories && typeof b.categories === "object") {
    for (const [cat, v] of Object.entries(b.categories as Record<string, unknown>)) {
      if (!EXPENSE_CATEGORIES.includes(cat)) return NextResponse.json({ error: `"${cat}" isn't an expense category` }, { status: 400 });
      const c = await checkNominal(v, undefined, book);
      if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
      await saveCategoryNominal(cat, c.code ?? null, book);
    }
  }
  return NextResponse.json({ book, codes: await nominalList(book, true), categories: await categoryNominals(book) });
}
