// Invoice matching (Dec 2026): file the invoice on the spend item chosen (or a new one on the line),
// keep the item's Gross and Net Cost up to date, and log the choice against what was suggested.
// An invoice number already filed comes back as a 409 warning unless confirmDuplicate is sent.
import { onlyOne } from "@/lib/onlyOne";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { toDate } from "@/lib/parse";
import { afterBudgetChange } from "@/lib/budgetAlerts";
import { INVOICE_MAX_BYTES, INVOICE_MIME, loadLines, matchScope } from "@/lib/invoiceMatch";
import { committedAfter, findDuplicate, overFlags, phaseFor, type InvoiceFacts } from "@/lib/invoiceMatchCore";

const str = (v: FormDataEntryValue | null, max = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: FormDataEntryValue | null) => {
  if (typeof v !== "string" || !v.trim()) return null;
  const n = Number(v.replace(/[£,\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};
const int = (v: FormDataEntryValue | null) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);

async function postOnce(req: NextRequest, form: FormData | null) {
  if (!form) return NextResponse.json({ error: "Choose an invoice to upload" }, { status: 400 });
  const lineId = int(form.get("lineId"));
  if (!lineId) return NextResponse.json({ error: "Pick the budget line it goes on" }, { status: 400 });
  const line = await prisma.budgetLine.findUnique({ where: { id: lineId }, select: { id: true, productionId: true, production: { select: { startDate: true, endDate: true } } } });
  if (!line) return NextResponse.json({ error: "That budget line isn't there any more" }, { status: 404 });
  const scope = await matchScope(line.productionId);
  if ("error" in scope) return scope.error;

  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose an invoice to upload" }, { status: 400 });
  if (!INVOICE_MIME.includes(file.type)) return NextResponse.json({ error: "Upload the invoice as a PDF or a photo" }, { status: 400 });
  if (file.size > INVOICE_MAX_BYTES) return NextResponse.json({ error: "That file is too large (20 MB at most)" }, { status: 400 });

  const expenseId = int(form.get("expenseId"));
  const facts: InvoiceFacts = {
    supplier: str(form.get("supplier"), 200), invoiceNumber: str(form.get("invoiceNumber"), 100), poNumber: str(form.get("poNumber"), 100),
    issueDate: str(form.get("issueDate"), 10), dueDate: str(form.get("dueDate"), 10),
    net: num(form.get("net")), vat: num(form.get("vat")), gross: num(form.get("gross")),
    summary: str(form.get("description"), 300), showName: null,
  };
  if (facts.gross == null && facts.net == null) return NextResponse.json({ error: "Fill in the invoice total" }, { status: 400 });
  const gross = facts.gross ?? Math.round((facts.net! + (facts.vat ?? 0)) * 100) / 100;
  const net = facts.net ?? (facts.vat != null ? Math.round((gross - facts.vat) * 100) / 100 : gross);
  if (!expenseId && !facts.summary) return NextResponse.json({ error: "Say what the new spend item is for" }, { status: 400 });

  const lines = await loadLines([line.productionId]);
  const opt = lines.find(l => l.lineId === lineId)!;
  const item = expenseId ? opt.items.find(x => x.expenseId === expenseId) ?? null : null;
  if (expenseId && !item) return NextResponse.json({ error: "That spend item isn't on this budget line" }, { status: 400 });

  if (form.get("confirmDuplicate") !== "true") {
    // Round 4 audit: an invoice already filed on any show this person can see, not just this one
    const wide = await matchScope(null);
    const dup = findDuplicate(facts, lines) ?? ("error" in wide ? null : findDuplicate(facts, await loadLines(wide.productionIds.filter(id => id !== line.productionId))));
    if (dup) return NextResponse.json({ duplicate: dup, error: `Invoice ${dup.invoiceNumber} is already on ${dup.lineLabel} › ${dup.expenseLabel}. File it again anyway?` }, { status: 409 });
  }
  const flags = overFlags(opt, item, net);

  const stored = await saveFile("spend-documents", file.name, await file.arrayBuffer(), file.type);
  const issued = form.get("issuedForPayment") === "true";
  const result = await prisma.$transaction(async tx => {
    const exp = item
      ? await tx.expense.findUniqueOrThrow({ where: { id: item.expenseId } })
      : await tx.expense.create({
          data: {
            budgetLineId: lineId, description: facts.summary!, supplier: facts.supplier, poNumber: facts.poNumber,
            phase: phaseFor(facts.issueDate, line.production.startDate?.toISOString() ?? null, line.production.endDate?.toISOString() ?? null),
          },
        });
    await tx.spendDocument.create({
      data: {
        expenseId: exp.id, type: "invoice", name: file.name, mime: file.type,
        file: stored.base64 ?? "", fileKey: stored.key,
        invoiceDate: toDate(facts.dueDate) ?? null, invoiceAmount: gross, invoiceNet: net,
        invoiceNumber: facts.invoiceNumber, issuedForPayment: issued,
      },
    });
    // Gross Cost = the invoices' total (as the spend form works it out); Net Cost never below what's invoiced
    const docs = await tx.spendDocument.findMany({ where: { expenseId: exp.id, type: "invoice" }, select: { invoiceAmount: true } });
    const spent = Math.round(docs.reduce((s, d) => s + (d.invoiceAmount ?? 0), 0) * 100) / 100;
    const committed = Math.round(committedAfter(item ? { committed: exp.committed, invoicedNet: item.invoicedNet } : null, net) * 100) / 100;
    return tx.expense.update({
      where: { id: exp.id },
      data: {
        spent, committed,
        ...(!exp.supplier && facts.supplier ? { supplier: facts.supplier } : {}),
        ...(!exp.poNumber && facts.poNumber ? { poNumber: facts.poNumber } : {}),
        ...(!exp.paymentDue && facts.dueDate ? { paymentDue: toDate(facts.dueDate) } : {}),
      },
      select: { id: true, description: true, spent: true, committed: true },
    });
  });

  // How the suggestions did (rank: 0 top, 1–2 another, -1 by hand)
  const rank = Number(form.get("rank"));
  await prisma.invoiceMatchLog.create({
    data: {
      userId: scope.userId, productionId: line.productionId, supplier: facts.supplier, invoiceNumber: facts.invoiceNumber,
      topLineId: int(form.get("topLineId")), topExpenseId: int(form.get("topExpenseId")),
      chosenLineId: lineId, chosenExpenseId: item ? item.expenseId : result.id,
      rank: Number.isInteger(rank) && rank >= -1 && rank <= 2 ? rank : -1,
    },
  }).catch(() => {});
  await afterBudgetChange(line.productionId);
  return NextResponse.json({ ok: true, expense: result, productionId: line.productionId, lineId, flags }, { status: 201 });
}

// Round 4 audit: the same invoice filed twice at once (a double click) only goes on once
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const f = form?.get("file");
  const key = `invoice:${String(form?.get("invoiceNumber") ?? "").trim().toLowerCase() || (f instanceof File ? `${f.name}:${f.size}` : "none")}`;
  return onlyOne(key, () => postOnce(req, form), () => NextResponse.json({ error: "That invoice is already being filed. Wait a moment and reload." }, { status: 409 }));
}
