// Recording a payment on an invoice exactly once (round 5 audit, 13 Dec 2026). Two clicks at once, or a
// click while the hourly Wise check runs, both read the same "paid so far"; only the first gets to move it
// on, so the second is refused instead of recording the money twice. settle() then works the real total
// out from the payments, as before.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { settle } from "@/lib/salesInvoices";

const r2 = (n: number) => Math.round(n * 100) / 100;
export const CHANGED = "Someone else has just changed this invoice's payments: refresh and look again";

type PaymentData = Omit<Prisma.InvoicePaymentUncheckedCreateInput, "invoiceId">;

/** Records the payment if the invoice's "paid so far" is still `seenPaid`; null if it changed meanwhile. */
export async function recordPayment(invoiceId: number, seenPaid: number, data: PaymentData) {
  const delta = data.kind === "refund" ? -Number(data.amount) : Number(data.amount);
  const claimed = await prisma.companyInvoice.updateMany({ where: { id: invoiceId, paidAmount: seenPaid }, data: { paidAmount: r2(seenPaid + delta) } });
  if (!claimed.count) return null;
  try {
    return await prisma.invoicePayment.create({ data: { ...data, invoiceId } });
  } catch (e) {
    await settle(invoiceId); // put "paid so far" back to what the payments say
    throw e;
  }
}
