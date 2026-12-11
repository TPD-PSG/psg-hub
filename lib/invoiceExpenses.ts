// Expenses on a freelancer's emailed invoice (11 Dec 2026, Toby: "read it in emailed in, assign the
// labour to the PO and then push expenses to the crew expenses tab").
//   The invoice is read as it arrives (the expense lines with the rest). When Finance file it against
//   the freelancer's PO or booking, the labour stays there and each expense line becomes a claim in
//   Crew expenses, waiting to be checked, marked as paid on this invoice, with the invoice as its
//   receipt. A line that matches a claim they've already sent links to that claim instead of being
//   added twice. The PO's "invoiced so far" then counts the labour only.
import { prisma } from "@/lib/prisma";
import { loadFile, saveFile } from "@/lib/storage";
import { expenseRates } from "@/lib/crewExpenses";
import { RECEIPT_TYPES } from "@/lib/crewExpensesCore";
import { alreadyClaimed, linePay, parseLines } from "@/lib/invoiceExpensesCore";

export type ExpenseTarget = { crewId: number; offerId?: number | null; pickId?: number | null; productionId?: number | null; hireId?: number | null };

/** Push the invoice's expense lines to Crew expenses. Returns what happened, for the filed note. */
export async function pushInvoiceExpenses(invoiceId: number, to: ExpenseTarget, userId: number): Promise<{ added: number; linked: number; total: number }> {
  const inv = await prisma.emailedInvoice.findUnique({ where: { id: invoiceId }, select: { id: true, name: true, mime: true, file: true, fileKey: true, expenseLines: true, issueDate: true } });
  const lines = parseLines(inv?.expenseLines);
  if (!inv || !lines?.length) return { added: 0, linked: 0, total: 0 };
  const { mileRate } = await expenseRates();
  const theirs = await prisma.crewExpense.findMany({
    where: { crewId: to.crewId, createdAt: { gte: new Date(Date.now() - 365 * 86400e3) } },
    select: { id: true, kind: true, amount: true, status: true, crewInvoiceId: true },
  });
  let buf: Buffer | null | undefined;
  let added = 0, linked = 0, total = 0;
  for (const l of lines) {
    if (l.addedId) continue;
    const { pay } = linePay(l, mileRate);
    if (pay == null) continue;
    const same = alreadyClaimed(l, mileRate, theirs.filter(c => !lines.some(x => x.addedId === c.id)), inv.id);
    if (same) {
      if (same.crewInvoiceId == null) await prisma.crewExpense.update({ where: { id: same.id }, data: { crewInvoiceId: inv.id } });
      l.addedId = same.id; linked++; total += same.amount;
      continue;
    }
    // The invoice itself is the receipt (its own copy, so removing the claim never removes the invoice)
    if (buf === undefined) buf = RECEIPT_TYPES.has(inv.mime) ? await loadFile(inv.fileKey, inv.file).catch(() => null) : null;
    const saved = buf ? await saveFile("crew-expenses", inv.name, buf, inv.mime) : null;
    const made = await prisma.crewExpense.create({
      data: {
        crewId: to.crewId, offerId: to.offerId ?? null, pickId: to.pickId ?? null, productionId: to.productionId ?? null, hireId: to.hireId ?? null,
        kind: l.kind, description: l.description, date: l.date ? new Date(`${l.date}T00:00:00Z`) : null,
        fromPlace: l.fromPlace, toPlace: l.toPlace, miles: l.kind === "mileage" ? l.miles : null, returnTrip: false,
        mileRate: l.kind === "mileage" ? mileRate : null, amount: pay,
        status: "submitted", source: "invoice", addedById: userId, crewInvoiceId: inv.id,
        ...(saved ? { receiptName: inv.name.slice(0, 120), receiptMime: inv.mime, receiptKey: saved.key, receiptData: saved.base64 } : {}),
      },
      select: { id: true },
    });
    l.addedId = made.id; added++; total += pay;
  }
  await prisma.emailedInvoice.update({ where: { id: inv.id }, data: { expenseLines: JSON.stringify(lines) } });
  return { added, linked, total: Math.round(total * 100) / 100 };
}
