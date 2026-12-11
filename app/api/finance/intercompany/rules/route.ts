// Inter-company rules (stage 1, 11 Dec 2026). GET: the rules page (settings, rules, dated changes and the
// pick lists), for anyone with Finance. POST: a new rule, Finance editors only.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { createRule, rulesPage } from "@/lib/intercompany";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { role: true } });
  return NextResponse.json({ ...(await rulesPage()), canEdit: !who.viewOnly, canAdmin: me?.role === "admin" });
}

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const r = await createRule(b, who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(r.rule, { status: 201 });
}
