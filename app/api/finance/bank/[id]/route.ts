// One Wise line (13 Dec 2026). PUT actions:
//  money in:  { action: "match", invoiceId | invoiceNumber } records it on a sales invoice
//  money out: { action: "match", invoiceId } pays (or ticks off) a supplier invoice; { action: "expense", expenseId }
//             matches card spend to an expense; { action: "code", nominalCode, tax, vat?, details?, remember? }
//             codes it straight to the books (direct debits, fees, anything with no invoice)
//  either:    "ignore" sets it aside; "undo" puts it back (taking off what matching did, if not in Sage yet)
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { codeLine, matchBill, matchExpense, matchIn, undoLine, type Done } from "@/lib/bankMatch";

const reply = (d: Done) => "ok" in d ? NextResponse.json(d) : NextResponse.json({ error: d.error }, { status: d.status });

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await requireFinanceEditor();
  if ("error" in w) return w.error;
  const who = { userId: w.userId, admin: w.admin };
  const id = Number((await params).id);
  const line = Number.isInteger(id) && id > 0 ? await prisma.bankLine.findUnique({ where: { id } }) : null;
  if (!line) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { action?: string; invoiceId?: unknown; invoiceNumber?: unknown; expenseId?: unknown; nominalCode?: unknown; tax?: unknown; vat?: unknown; details?: unknown; remember?: unknown };

  if (b.action === "ignore") {
    if (line.status !== "new") return NextResponse.json({ error: "It's already been dealt with" }, { status: 409 });
    await prisma.bankLine.update({ where: { id }, data: { status: "ignored", byId: who.userId, doneAt: new Date(), auto: false } });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "undo") return reply(await undoLine(line, who));
  if (b.action === "code") return reply(await codeLine(line, { nominalCode: b.nominalCode, tax: b.tax, vat: b.vat, details: b.details, remember: b.remember === true }, who));
  if (b.action === "expense") {
    if (line.direction !== "out") return NextResponse.json({ error: "Only money out matches an expense" }, { status: 400 });
    return reply(await matchExpense(line, Number(b.expenseId), who));
  }
  if (b.action !== "match") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const typed = typeof b.invoiceNumber === "string" ? b.invoiceNumber.trim() : "";
  if (line.direction === "out") {
    // By id (a suggestion), or the supplier's invoice number Finance typed
    let invId = Number(b.invoiceId);
    if (!(invId > 0) && typed) {
      const hits = await prisma.companyInvoice.findMany({ where: { type: "purchase", kind: "invoice", reference: typed, status: { not: "void" } }, select: { id: true }, take: 2 });
      if (!hits.length) return NextResponse.json({ error: `No supplier invoice with the number ${typed}` }, { status: 404 });
      if (hits.length > 1) return NextResponse.json({ error: `More than one supplier invoice is numbered ${typed}: pick it from the suggestions or match it on the invoice` }, { status: 409 });
      invId = hits[0].id;
    }
    return reply(await matchBill(line, invId, who));
  }
  let invId = Number(b.invoiceId);
  if (!(invId > 0) && typed) {
    const inv = await prisma.companyInvoice.findFirst({ where: { type: "sales", kind: "invoice", number: typed }, select: { id: true } });
    if (!inv) return NextResponse.json({ error: `No sales invoice numbered ${typed}` }, { status: 404 });
    invId = inv.id;
  }
  return reply(await matchIn(line, invId, who));
}
