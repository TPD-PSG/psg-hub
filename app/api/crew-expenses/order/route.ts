// Put a job's claims in order (12 Dec 2026): dragged on Crew expenses. The order is kept on each claim
// and used for the list and the expenses sheet. POST { ids: [claim ids, first to last] }
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireExpenseChecker } from "@/lib/crewExpenseStaff";

export async function POST(req: Request) {
  const c = await requireExpenseChecker();
  if ("error" in c) return c.error;
  const b = await req.json().catch(() => ({}));
  const ids: number[] = Array.isArray(b?.ids) ? b.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0) : [];
  if (!ids.length || ids.length > 500 || new Set(ids).size !== ids.length) return NextResponse.json({ error: "Send the claims in their order" }, { status: 400 });
  if ((await prisma.crewExpense.count({ where: { id: { in: ids } } })) !== ids.length) return NextResponse.json({ error: "Some of those claims aren't there any more: reload the page" }, { status: 404 });
  await prisma.$transaction(ids.map((id, i) => prisma.crewExpense.update({ where: { id }, data: { sortOrder: i } })));
  return NextResponse.json({ ok: true });
}
