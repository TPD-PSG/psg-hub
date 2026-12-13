// Sage 50 export (6 Dec 2026), Finance only. GET: what's ready to go (by Sage type), what's held back
// and why, the settings, and the batches made so far. POST: make a batch from everything ready.
// One Sage company at a time (13 Dec 2026): ?book=tws for TWS's own Sage, else PSG's.
import { NextRequest, NextResponse } from "next/server";
import { readBook } from "@/lib/nominalCore";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { makeExport, pending, summary, twsBookIds } from "@/lib/sageExport";

export const dynamic = "force-dynamic";

// How many accounts a record file holds: its lines less the header
const lines = (csv: string | null) => (csv ? Math.max(0, csv.trim().split(/\r?\n/).length - 1) : 0);

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const book = readBook(req.nextUrl.searchParams.get("book"));
  const p = await pending(book);
  const tws = await twsBookIds();
  const exports = await prisma.sageExport.findMany({
    where: { book }, orderBy: { id: "desc" }, take: 50,
    select: { id: true, book: true, createdAt: true, rows: true, invoices: true, payments: true, expenses: true, summary: true, undoneAt: true, customersCsv: true, suppliersCsv: true, by: { select: { name: true } }, undoneBy: { select: { name: true } } },
  });
  // Things to put right in Sage by hand (13 Dec 2026), and the corrections waiting to go
  const toFix = await prisma.sageAdjustment.findMany({
    where: { kind: "manual", doneAt: null, invoice: book === "tws" ? { entityId: { in: tws } } : { OR: [{ entityId: null }, { entityId: { notIn: tws } }] } }, orderBy: { id: "asc" }, take: 200,
    select: { id: true, createdAt: true, note: true, reason: true, invoiceId: true, by: { select: { name: true } } },
  });
  const corrections = await prisma.sageAdjustment.findMany({ where: { id: { in: p.adjIds } }, orderBy: { id: "asc" }, select: { id: true, note: true, reason: true, invoiceId: true } });
  return NextResponse.json({
    book, settings: p.settings,
    ready: { rows: p.rows.length, invoices: p.invIds.length, payments: p.payIds.length, expenses: p.expIds.length, byType: summary(p.rows) },
    corrections, toFix: toFix.map(t => ({ ...t, by: t.by?.name ?? null })),
    held: p.held,
    newAccounts: p.newAccounts, // set up in Sage by this export (13 Dec 2026)
    exports: exports.map(({ customersCsv, suppliersCsv, ...e }) => ({ ...e, summary: JSON.parse(e.summary || "{}"), by: e.by?.name ?? null, undoneBy: e.undoneBy?.name ?? null, newCustomers: lines(customersCsv), newSuppliers: lines(suppliersCsv) })),
  });
}

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const book = readBook(req.nextUrl.searchParams.get("book"));
  try {
    const r = await makeExport(who.userId, book);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't make the export" }, { status: 409 });
  }
}
