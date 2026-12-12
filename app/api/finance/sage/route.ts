// Sage 50 export (6 Dec 2026), Finance only. GET: what's ready to go (by Sage type), what's held back
// and why, the settings, and the batches made so far. POST: make a batch from everything ready.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { makeExport, pending, summary } from "@/lib/sageExport";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const p = await pending();
  const exports = await prisma.sageExport.findMany({
    orderBy: { id: "desc" }, take: 50,
    select: { id: true, createdAt: true, rows: true, invoices: true, payments: true, expenses: true, summary: true, undoneAt: true, by: { select: { name: true } }, undoneBy: { select: { name: true } } },
  });
  // Things to put right in Sage by hand (13 Dec 2026), and the corrections waiting to go
  const toFix = await prisma.sageAdjustment.findMany({
    where: { kind: "manual", doneAt: null }, orderBy: { id: "asc" }, take: 200,
    select: { id: true, createdAt: true, note: true, reason: true, invoiceId: true, by: { select: { name: true } } },
  });
  const corrections = await prisma.sageAdjustment.findMany({ where: { id: { in: p.adjIds } }, orderBy: { id: "asc" }, select: { id: true, note: true, reason: true, invoiceId: true } });
  return NextResponse.json({
    settings: p.settings,
    ready: { rows: p.rows.length, invoices: p.invIds.length, payments: p.payIds.length, expenses: p.expIds.length, byType: summary(p.rows) },
    corrections, toFix: toFix.map(t => ({ ...t, by: t.by?.name ?? null })),
    held: p.held,
    exports: exports.map(e => ({ ...e, summary: JSON.parse(e.summary || "{}"), by: e.by?.name ?? null, undoneBy: e.undoneBy?.name ?? null })),
  });
}

export async function POST() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  try {
    const r = await makeExport(who.userId);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't make the export" }, { status: 409 });
  }
}
