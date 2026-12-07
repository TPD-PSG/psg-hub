// Sage nominal codes (7 Dec 2026). GET: the list and each expense category's default code, for anyone who can
// see Finance (the expense form picks from it). PUT: Finance editors rename, hide or add codes, and change a
// category's default.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { prisma } from "@/lib/prisma";
import { goodNominalCode } from "@/lib/nominalCore";
import { categoryNominals, checkNominal, nominalList, saveCategoryNominal } from "@/lib/nominalCodes";
import { EXPENSE_CATEGORIES } from "@/app/finance/financeTypes";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await auth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const all = req.nextUrl.searchParams.get("all") === "1";
  return NextResponse.json({ codes: await nominalList(all), categories: await categoryNominals() });
}

export async function PUT(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { codes?: unknown; categories?: unknown };
  await nominalList(); // fill it first, so an edit never lands on an empty list
  if (Array.isArray(b.codes)) {
    for (const raw of b.codes as { code?: unknown; name?: unknown; active?: unknown }[]) {
      const code = String(raw?.code ?? "").trim();
      if (!goodNominalCode(code)) return NextResponse.json({ error: `"${code}" isn't a nominal code: 4 to 8 numbers, like 7400` }, { status: 400 });
      const name = raw.name === undefined ? undefined : String(raw.name).trim().slice(0, 80);
      if (name !== undefined && !name) return NextResponse.json({ error: `Give ${code} a name` }, { status: 400 });
      const active = raw.active === undefined ? undefined : raw.active === true;
      const had = await prisma.nominalCode.findUnique({ where: { code } });
      if (!had && !name) return NextResponse.json({ error: `Give ${code} a name` }, { status: 400 });
      if (had) await prisma.nominalCode.update({ where: { code }, data: { ...(name !== undefined ? { name } : {}), ...(active !== undefined ? { active } : {}) } });
      else await prisma.nominalCode.create({ data: { code, name: name!, active: active ?? true } });
    }
  }
  if (b.categories && typeof b.categories === "object") {
    for (const [cat, v] of Object.entries(b.categories as Record<string, unknown>)) {
      if (!EXPENSE_CATEGORIES.includes(cat)) return NextResponse.json({ error: `"${cat}" isn't an expense category` }, { status: 400 });
      const c = await checkNominal(v);
      if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
      await saveCategoryNominal(cat, c.code ?? null);
    }
  }
  return NextResponse.json({ codes: await nominalList(true), categories: await categoryNominals() });
}
