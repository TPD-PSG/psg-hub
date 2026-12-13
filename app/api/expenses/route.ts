import { NextRequest, NextResponse } from "next/server";
import { bookOfProduction, categoryNominals, checkNominal } from "@/lib/nominalCodes";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { money, toDate } from "@/lib/parse";
import { financeLevel } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = Number((session.user as { id?: string }).id);
  const u = session.user as { role?: string; permissions?: string | null };
  // Admins and Finance (view only too) see everyone's claims (6 Dec 2026); everyone else their own
  const where = financeLevel(u.role, u.permissions) ? {} : { submittedByUserId: userId };

  const expenses = await prisma.productionExpense.findMany({
    where,
    orderBy: { date: "desc" },
    include: {
      productionLink: { select: { id: true, name: true } },
      submittedByUser: { select: { id: true, name: true, avatarUrl: true } },
    },
  });
  return NextResponse.json(expenses);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = Number((session.user as { id?: string }).id);
  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { description: "Say what the expense was for" });
  if (bad) return bad;
  // Nominal code (7 Dec 2026): the one picked, else the category's default
  const category = body.category || "misc";
  // TWS is its own Sage company (13 Dec 2026): a TWS show's expenses use TWS's list
  const book = await bookOfProduction(body.productionId ? Number(body.productionId) : null);
  const code = await checkNominal(body.nominalCode, undefined, book);
  if ("error" in code) return NextResponse.json({ error: code.error }, { status: 400 });
  const nominalCode = code.code ?? (await categoryNominals(book))[category] ?? null;

  const expense = await prisma.productionExpense.create({
    data: {
      production: body.production || null,
      productionId: body.productionId ? Number(body.productionId) : null,
      submittedByUserId: userId,
      category,
      nominalCode,
      description: body.description,
      supplier: body.supplier || null,
      netAmount: (money(body.netAmount) ?? 0),
      vatAmount: (money(body.vatAmount) ?? 0),
      date: (toDate(body.date) ?? null),
      paymentMethod: body.paymentMethod || "to_pay",
      status: "pending",
      reference: body.reference || null,
      notes: body.notes || null,
    },
    include: {
      productionLink: { select: { id: true, name: true } },
      submittedByUser: { select: { id: true, name: true, avatarUrl: true } },
    },
  });
  return NextResponse.json(expense);
}
