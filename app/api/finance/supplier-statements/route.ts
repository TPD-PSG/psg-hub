// Checking a supplier's statement (13 Dec 2026). POST { supplierId, lines }: the lines (from a CSV, or the
// PDF reader) against the Hub's purchase invoices from that supplier. Nothing is saved.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { compareStatement, type StLine } from "@/lib/supplierStatementCore";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { supplierId?: unknown; lines?: unknown };
  const sup = Number(b.supplierId) > 0 ? await prisma.supplier.findUnique({ where: { id: Number(b.supplierId) }, select: { id: true, name: true } }) : null;
  if (!sup) return NextResponse.json({ error: "Pick the supplier" }, { status: 400 });
  const lines: StLine[] = (Array.isArray(b.lines) ? b.lines : []).slice(0, 2000).flatMap((l: Record<string, unknown>) => {
    const amount = Number(l.amount), kind = ["invoice", "credit", "payment"].includes(String(l.kind)) ? String(l.kind) as StLine["kind"] : null;
    const date = typeof l.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(l.date) ? l.date : null;
    return Number.isFinite(amount) && amount > 0 && kind ? [{ ref: String(l.ref ?? "").slice(0, 60), date, kind, amount: r2(amount) }] : [];
  });
  if (!lines.length) return NextResponse.json({ error: "No lines found on the statement" }, { status: 400 });
  const hub = await prisma.companyInvoice.findMany({ where: { type: "purchase", supplierId: sup.id }, select: { id: true, reference: true, kind: true, netAmount: true, vatAmount: true, paidAmount: true, status: true, issueDate: true, number: true }, take: 5000 });
  const out = compareStatement(lines, hub.map(h => ({ id: h.id, reference: h.reference, kind: h.kind, gross: r2(h.netAmount + h.vatAmount), left: r2(h.netAmount + h.vatAmount - h.paidAmount), status: h.status, issueDate: h.issueDate?.toISOString() ?? null, number: h.number })));
  return NextResponse.json({ supplier: sup, ...out });
}
