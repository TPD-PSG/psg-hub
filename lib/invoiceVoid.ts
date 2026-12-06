// Void instead of delete (6 Dec 2026). A draft (a sales invoice or credit note with no number that
// hasn't been sent) can still be deleted. Anything else (a numbered or sent sales invoice, any supplier
// invoice) is kept and marked void, with who, when and why, so the numbers and the trail stay whole.
// Can't be voided while money is against it: payments, issued credit notes, or a payment run.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { settle } from "@/lib/salesInvoices";
import { logInvoice } from "@/lib/invoiceHistory";

type Inv = { type: string; number: string | null; status: string; sentAt: Date | null };

/** A draft: a sales invoice or credit note with no number that hasn't been sent. Only these delete. */
export const isDraft = (inv: Inv) => inv.type === "sales" && !inv.number && !inv.sentAt && inv.status === "draft";

/** Finance staff for drafts and purchase invoices; admins for issued sales invoices. */
export async function mayChangeInvoice(inv: Inv) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who;
  const session = await auth();
  const admin = (session?.user as { role?: string } | undefined)?.role === "admin";
  const issued = inv.type === "sales" && (!!inv.number || !!inv.sentAt || inv.status !== "draft");
  if (issued && !admin) return { error: NextResponse.json({ error: "It's been issued, so only an admin can change it. Put a mistake right with a credit note." }, { status: 403 }) };
  return who;
}

/** Why it can't be voided right now, or null if it can. */
export async function voidBlocker(id: number): Promise<{ error: string; status: number } | null> {
  const inv = await prisma.companyInvoice.findUnique({
    where: { id },
    select: {
      type: true, number: true, status: true, sentAt: true,
      _count: { select: { payments: true } },
      creditNotes: { where: { status: { not: "void" } }, select: { number: true } },
      paymentRunItems: { select: { run: { select: { number: true, status: true } } } },
    },
  });
  if (!inv) return { error: "Not found", status: 404 };
  if (inv.status === "void") return { error: "It's already void", status: 409 };
  if (isDraft(inv)) return { error: "It's still a draft: delete it instead", status: 400 };
  if (inv._count.payments) return { error: "Payments are recorded against it: remove them first, then void it", status: 409 };
  if (inv.creditNotes.length) return { error: `Credit note${inv.creditNotes.length === 1 ? "" : "s"} ${inv.creditNotes.map(c => c.number ?? "(draft)").join(", ")} ${inv.creditNotes.length === 1 ? "is" : "are"} against it: void or delete ${inv.creditNotes.length === 1 ? "that" : "those"} first`, status: 409 };
  const run = inv.paymentRunItems.find(i => i.run);
  if (run) return { error: `It's on payment run ${run.run.number}: take it off the run first`, status: 409 };
  return null;
}

/** Marks it void. Returns a warning to pass on if it's already gone to Sage. */
export async function voidInvoice(id: number, userId: number, reason: string) {
  const inv = await prisma.companyInvoice.update({
    where: { id },
    data: { status: "void", voidedAt: new Date(), voidedById: userId, voidReason: reason.slice(0, 500), paidAt: null },
    select: { id: true, kind: true, creditForId: true, sageExportId: true, number: true, reference: true },
  });
  // Let go of what it was raised for, so a fresh invoice can be raised (as deleting did)
  await prisma.crewExpense.updateMany({ where: { salesInvoiceId: id }, data: { salesInvoiceId: null } });
  await prisma.rentalHire.updateMany({ where: { invoiceId: id }, data: { invoiceId: null } });
  if (inv.creditForId) {
    await settle(inv.creditForId);
    await logInvoice(inv.creditForId, "credited", userId, { detail: `Credit note ${inv.number ?? ""} voided: it no longer counts against this invoice`.replace("  ", " ") });
  }
  await logInvoice(id, "void", userId, { detail: reason });
  return { warning: inv.sageExportId ? "It had already gone to Sage: void or reverse it in Sage too." : null };
}
