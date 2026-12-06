// Supplier bank details (6 Dec 2026). Typed in by Finance only, kept apart from the supplier record
// (which other sections can read), every change logged, and the rest of Finance told: a changed
// account is how invoice fraud usually works, so it should never go unnoticed.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { financePeople } from "@/lib/purchaseApproval";
import { maskAccount, showSortCode } from "@/lib/wiseCsv";

/** Changed this recently: check it with the supplier (by phone, from a number we already had) before paying. */
export const RECENT_DAYS = 14;

export type BankView = { accountName: string; sortCode: string; accountNumber: string; masked: string; receiverType: string; updatedAt: Date; changedAt: Date; updatedBy: string | null; recent: boolean };

const view = (b: { accountName: string; sortCode: string; accountNumber: string; receiverType: string; updatedAt: Date; changedAt: Date; updatedBy: { name: string } | null }, full: boolean): BankView => ({
  accountName: b.accountName, sortCode: showSortCode(b.sortCode), accountNumber: full ? b.accountNumber : maskAccount(b.accountNumber), masked: maskAccount(b.accountNumber),
  receiverType: b.receiverType, updatedAt: b.updatedAt, changedAt: b.changedAt, updatedBy: b.updatedBy?.name ?? null,
  recent: Date.now() - b.changedAt.getTime() < RECENT_DAYS * 86400e3,
});

/** Bank details for some suppliers, account numbers masked unless `full`. */
export async function banksFor(supplierIds: number[], full = false) {
  if (!supplierIds.length) return new Map<number, BankView>();
  const rows = await prisma.supplierBank.findMany({ where: { supplierId: { in: supplierIds } }, include: { updatedBy: { select: { name: true } } } });
  return new Map(rows.map(r => [r.supplierId, view(r, full)]));
}

/** Saves (or removes) a supplier's bank details, logs it and tells the rest of Finance. */
export async function saveBank(supplierId: number, userId: number, bank: { accountName: string; sortCode: string; accountNumber: string; receiverType: string } | null) {
  const [sup, before, me] = await Promise.all([
    prisma.supplier.findUnique({ where: { id: supplierId }, select: { name: true } }),
    prisma.supplierBank.findUnique({ where: { supplierId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
  ]);
  if (!sup) return { error: "That supplier isn't there", status: 404 };
  if (!bank) {
    if (!before) return { ok: true, changed: false };
    await prisma.$transaction([
      prisma.supplierBank.delete({ where: { supplierId } }),
      prisma.supplierBankChange.create({ data: { supplierId, byId: userId, what: "removed", before: `${showSortCode(before.sortCode)} ${maskAccount(before.accountNumber)}` } }),
    ]);
    await tell(supplierId, userId, `${me?.name ?? "Someone"} removed ${sup.name}'s bank details`, `They were ${showSortCode(before.sortCode)} ${maskAccount(before.accountNumber)}.`);
    return { ok: true, changed: true };
  }
  const same = before && before.accountName === bank.accountName && before.sortCode === bank.sortCode && before.accountNumber === bank.accountNumber && before.receiverType === bank.receiverType;
  if (same) return { ok: true, changed: false };
  const moved = !before || before.sortCode !== bank.sortCode || before.accountNumber !== bank.accountNumber;
  const now = `${showSortCode(bank.sortCode)} ${maskAccount(bank.accountNumber)}`;
  await prisma.$transaction([
    prisma.supplierBank.upsert({ where: { supplierId }, create: { supplierId, ...bank, updatedById: userId, changedAt: new Date() }, update: { ...bank, updatedById: userId, ...(moved ? { changedAt: new Date() } : {}) } }),
    prisma.supplierBankChange.create({ data: { supplierId, byId: userId, what: before ? (moved ? "changed" : "renamed") : "added", before: before ? `${showSortCode(before.sortCode)} ${maskAccount(before.accountNumber)} (${before.accountName})` : null, after: `${now} (${bank.accountName})` } }),
  ]);
  if (moved) {
    await tell(supplierId, userId,
      before ? `${me?.name ?? "Someone"} changed ${sup.name}'s bank account` : `${me?.name ?? "Someone"} added ${sup.name}'s bank details`,
      before ? `From ${showSortCode(before.sortCode)} ${maskAccount(before.accountNumber)} to ${now}. If you didn't expect this, check it with ${sup.name} by phone before paying them.` : `${now}. Check them with ${sup.name} before the first payment.`);
  }
  return { ok: true, changed: true };
}

async function tell(supplierId: number, byId: number, title: string, body: string) {
  const ids = (await financePeople()).filter(id => id !== byId);
  await notify(ids, { title, body, link: "/finance?tab=payruns", kind: "supplier_bank_changed" }).catch(() => {});
}

/** The log of changes to one supplier's bank details, newest first. */
export async function bankHistory(supplierId: number) {
  const rows = await prisma.supplierBankChange.findMany({ where: { supplierId }, orderBy: { at: "desc" }, take: 20, include: { by: { select: { name: true } } } });
  return rows.map(r => ({ at: r.at, what: r.what, before: r.before, after: r.after, by: r.by?.name ?? null }));
}
