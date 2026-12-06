// Who may see and change an expense claim's receipts (26 Nov 2026, audit round 2): the person who
// submitted it, an admin, or Finance (6 Dec 2026: Finance sees all; "view only" Finance can't change).
// Same rule as the expenses list.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { financeLevel } from "@/lib/permissions";

export async function expenseOwnerAccess(rawId: string | number, opts: { write?: boolean } = {}): Promise<{ expenseId: number } | { error: NextResponse }> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const id = Number(rawId);
  const e = Number.isInteger(id) ? await prisma.productionExpense.findUnique({ where: { id }, select: { id: true, submittedByUserId: true } }) : null;
  const fin = financeLevel(u.role, u.permissions);
  const mine = !!e && e.submittedByUserId === Number(u.id);
  if (!e || (!mine && !fin)) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (opts.write && !mine && fin !== "full") return { error: NextResponse.json({ error: "You have view-only access to Finance" }, { status: 403 }) };
  return { expenseId: e.id };
}
