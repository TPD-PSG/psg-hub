// Aged debtors and creditors (6 Dec 2026), Finance only. One line per client or supplier with what's
// in each age band, the invoices behind each line, and when each client last had a statement.
import { scopedEntity } from "@/lib/financeScope";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { aged, entityParam } from "@/lib/aged";
import { agedTotals } from "@/lib/agedCore";
import { daysOver } from "@/lib/moneyOwed";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const side = req.nextUrl.searchParams.get("side") === "creditors" ? "creditors" : "debtors";
  const today = new Date();
  // Company limits (13 Dec 2026): one of their companies
  const sc = scopedEntity(who.limit, entityParam(req));
  if ("error" in sc) return NextResponse.json({ error: sc.error }, { status: 403 });
  const [{ items, parties }, entities] = await Promise.all([
    aged(side, sc.entity, today),
    prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, shortName: true } }),
  ]);
  const ids = parties.map(p => p.partyId).filter((x): x is number => x != null);
  const sent = side === "debtors" && ids.length ? await prisma.statementSent.findMany({
    where: { clientId: { in: ids } }, orderBy: { at: "desc" }, select: { clientId: true, at: true, mode: true, by: { select: { name: true } } },
  }) : [];
  const lastStatement: Record<number, { at: string; mode: string; by: string | null }> = {};
  for (const s of sent) lastStatement[s.clientId] ??= { at: s.at.toISOString(), mode: s.mode, by: s.by?.name ?? null };
  return NextResponse.json({
    side, entities, totals: agedTotals(parties), lastStatement,
    parties: parties.map(p => ({ ...p, oldestDays: Number.isFinite(p.oldestDays) ? p.oldestDays : 0 })),
    items: items.map(i => ({
      partyKey: i.partyKey, id: i.id, reference: i.reference, description: i.description,
      issueDate: i.issueDate?.toISOString() ?? null, due: i.due?.toISOString() ?? null, daysOver: daysOver(i.due, today), left: i.left,
    })),
  });
}
