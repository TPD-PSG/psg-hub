// Supplier bank details (6 Dec 2026). Typed in by Finance only, kept apart from the supplier record
// (which other sections can read), every change logged, and the rest of Finance told: a changed
// account is how invoice fraud usually works, so it should never go unnoticed.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { financePeople } from "@/lib/purchaseApproval";
import { maskAccount, showSortCode } from "@/lib/wiseCsv";
import { isSealed, seal, unseal } from "@/lib/privateSeal";
import { canPayAlone } from "@/lib/approvalLimits";

/** Changed this recently: check it with the supplier (by phone, from a number we already had) before paying. */
export const RECENT_DAYS = 14;

export type BankView = {
  accountName: string; sortCode: string; accountNumber: string; masked: string; receiverType: string; updatedAt: Date; changedAt: Date; updatedBy: string | null; recent: boolean;
  /** 8 Dec 2026: they typed it themselves. needsCheck (13 Dec 2026: anyone's new or changed account) until
   *  someone ticks that it's been checked by phone; the Wise file leaves them out until then */
  byThemselves: boolean; needsCheck: boolean; checkedAt: Date | null; checkedBy: string | null;
};

type Row = { accountName: string; sortCode: string; accountNumber: string; receiverType: string; updatedAt: Date; changedAt: Date; updatedBy: { name: string } | null; byThemselves: boolean; checkedAt: Date | null; checkedBy: { name: string } | null };
const view = (b: Row, full: boolean): BankView => ({
  accountName: b.accountName, sortCode: showSortCode(b.sortCode), accountNumber: full ? b.accountNumber : maskAccount(b.accountNumber), masked: maskAccount(b.accountNumber),
  receiverType: b.receiverType, updatedAt: b.updatedAt, changedAt: b.changedAt, updatedBy: b.updatedBy?.name ?? (b.byThemselves ? "them" : null),
  recent: Date.now() - b.changedAt.getTime() < RECENT_DAYS * 86400e3,
  byThemselves: b.byThemselves, needsCheck: !b.checkedAt, checkedAt: b.checkedAt, checkedBy: b.checkedBy?.name ?? null,
});

// Stage 1b of replacing TeamTrack (7 Dec 2026): the sort code and account number are stored encrypted.
// Rows saved before that are read as they are and encrypted the first time they're read.
const sealNo = (v: string) => seal(v, "supplier-bank");
const openNo = (v: string) => unseal(v, "supplier-bank") ?? "";

/** Bank details for some suppliers, account numbers masked unless `full`. */
export async function banksFor(supplierIds: number[], full = false) {
  if (!supplierIds.length) return new Map<number, BankView>();
  const rows = await prisma.supplierBank.findMany({ where: { supplierId: { in: supplierIds } }, include: { updatedBy: { select: { name: true } }, checkedBy: { select: { name: true } } } });
  const plain = rows.filter(r => !isSealed(r.sortCode) || !isSealed(r.accountNumber));
  for (const r of plain) {
    await prisma.supplierBank.update({ where: { id: r.id }, data: { sortCode: sealNo(openNo(r.sortCode)), accountNumber: sealNo(openNo(r.accountNumber)), updatedAt: r.updatedAt } }).catch(() => {});
  }
  return new Map(rows.map(r => [r.supplierId, view({ ...r, sortCode: openNo(r.sortCode), accountNumber: openNo(r.accountNumber) }, full)]));
}

/** Logs that someone saw full bank details (Finance's form) or put them in a Wise file. */
export async function logBankLook(supplierIds: number[], userId: number, what: "viewed" | "exported", after: string | null = null) {
  if (!supplierIds.length) return;
  await prisma.supplierBankChange.createMany({ data: supplierIds.map(supplierId => ({ supplierId, byId: userId || null, what, after })) });
}

/** Saves (or removes) a supplier's bank details, logs it and tells the rest of Finance.
 *  `themselves` (8 Dec 2026): the crew member typed it (details link or crew app), not a Finance login. */
export async function saveBank(supplierId: number, userId: number, bank: { accountName: string; sortCode: string; accountNumber: string; receiverType: string } | null, themselves?: { name: string }) {
  const [sup, before, me] = await Promise.all([
    prisma.supplier.findUnique({ where: { id: supplierId }, select: { name: true } }),
    prisma.supplierBank.findUnique({ where: { supplierId } }).then(b => b && { ...b, sortCode: openNo(b.sortCode), accountNumber: openNo(b.accountNumber) }),
    userId ? prisma.user.findUnique({ where: { id: userId }, select: { name: true } }) : Promise.resolve(themselves ?? null),
  ]);
  const byId = themselves ? null : userId || null;
  const byName = themselves?.name ?? null;
  if (!sup) return { error: "That supplier isn't there", status: 404 };
  if (!bank) {
    if (!before) return { ok: true, changed: false };
    await prisma.$transaction([
      prisma.supplierBank.delete({ where: { supplierId } }),
      prisma.supplierBankChange.create({ data: { supplierId, byId, byName, what: "removed", before: `${showSortCode(before.sortCode)} ${maskAccount(before.accountNumber)}` } }),
    ]);
    await tell(supplierId, userId, `${me?.name ?? "Someone"} removed ${sup.name}'s bank details`, `They were ${showSortCode(before.sortCode)} ${maskAccount(before.accountNumber)}.`);
    return { ok: true, changed: true };
  }
  const same = before && before.accountName === bank.accountName && before.sortCode === bank.sortCode && before.accountNumber === bank.accountNumber && before.receiverType === bank.receiverType;
  if (same) return { ok: true, changed: false };
  // 13 Dec 2026: a new or changed account needs checking by phone before the Wise file pays it: by
  // someone other than whoever typed it, unless that's someone who can pay alone (then it's checked now)
  const moved = !before || before.sortCode !== bank.sortCode || before.accountNumber !== bank.accountNumber;
  const saver = !themselves && userId ? await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } }) : null;
  const alone = !!saver && await canPayAlone(saver);
  const check = moved ? (alone ? { checkedAt: new Date(), checkedById: userId } : { checkedAt: null, checkedById: null }) : {};
  const who = themselves ? { updatedById: null, byThemselves: true, checkedAt: null, checkedById: null } : { updatedById: userId, byThemselves: false, ...check };
  const now = `${showSortCode(bank.sortCode)} ${maskAccount(bank.accountNumber)}`;
  const sealed = { sortCode: sealNo(bank.sortCode), accountNumber: sealNo(bank.accountNumber) };
  await prisma.$transaction([
    prisma.supplierBank.upsert({ where: { supplierId }, create: { supplierId, ...bank, ...sealed, ...who, changedAt: new Date() }, update: { ...bank, ...sealed, ...who, ...(moved ? { changedAt: new Date() } : {}) } }),
    prisma.supplierBankChange.create({ data: { supplierId, byId, byName, what: before ? (moved ? "changed" : "renamed") : "added", before: before ? `${showSortCode(before.sortCode)} ${maskAccount(before.accountNumber)} (${before.accountName})` : null, after: `${now} (${bank.accountName})` } }),
  ]);
  if (themselves) {
    // Always tell Finance, even a name-only change: they typed it, nobody at PSG has seen it
    await tell(supplierId, 0,
      before ? `${themselves.name} changed their own bank details` : `${themselves.name} added their own bank details`,
      `${before ? `From ${showSortCode(before.sortCode)} ${maskAccount(before.accountNumber)} to ${now}` : now}. Ring them on a number you already had to check, then tick it as checked on their crew profile. Payment runs warn until you do.`);
  } else if (moved) {
    await tell(supplierId, userId,
      before ? `${me?.name ?? "Someone"} changed ${sup.name}'s bank account` : `${me?.name ?? "Someone"} added ${sup.name}'s bank details`,
      before ? `From ${showSortCode(before.sortCode)} ${maskAccount(before.accountNumber)} to ${now}. ${alone ? "If you didn't expect this, check it with them by phone." : `Ring ${sup.name} on a number you already had, then tick it as checked: the Wise file leaves them out until then.`}` : `${now}. ${alone ? "" : "Ring them to check, then tick it as checked: the Wise file leaves them out until then."}`.trim());
  }
  return { ok: true, changed: true };
}

/** Finance has rung them and checked the details they typed (8 Dec 2026). */
export async function markBankChecked(supplierId: number, userId: number) {
  const b = await prisma.supplierBank.findUnique({ where: { supplierId }, select: { id: true, byThemselves: true, checkedAt: true, updatedById: true } });
  if (!b) return { error: "There are no bank details to check", status: 404 } as const;
  if (b.checkedAt) return { ok: true, changed: false } as const;
  // Not the person who typed them in (13 Dec 2026), unless they can pay alone
  if (b.updatedById && b.updatedById === userId) {
    const me = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
    if (!me || !(await canPayAlone(me))) return { error: "You typed these in, so someone else checks them", status: 403 } as const;
  }
  await prisma.$transaction([
    prisma.supplierBank.update({ where: { supplierId }, data: { checkedAt: new Date(), checkedById: userId || null } }),
    prisma.supplierBankChange.create({ data: { supplierId, byId: userId || null, what: "checked", after: "checked by phone" } }),
  ]);
  return { ok: true, changed: true } as const;
}

async function tell(supplierId: number, byId: number, title: string, body: string) {
  const ids = (await financePeople()).filter(id => id !== byId);
  await notify(ids, { title, body, link: "/finance?tab=payruns", kind: "supplier_bank_changed" }).catch(() => {});
}

/** The log of changes to one supplier's bank details, newest first. */
export async function bankHistory(supplierId: number) {
  const rows = await prisma.supplierBankChange.findMany({ where: { supplierId, what: { notIn: ["viewed", "exported"] } }, orderBy: { at: "desc" }, take: 20, include: { by: { select: { name: true } } } });
  return rows.map(r => ({ at: r.at, what: r.what, before: r.before, after: r.after, by: r.by?.name ?? (r.byName ? `${r.byName} (themselves)` : null) }));
}

/** Who has looked at the full numbers or put them in a Wise file (stage 1b), newest first. */
export async function bankLooks(supplierId: number) {
  const rows = await prisma.supplierBankChange.findMany({ where: { supplierId, what: { in: ["viewed", "exported"] } }, orderBy: { at: "desc" }, take: 20, include: { by: { select: { name: true } } } });
  return rows.map(r => ({ at: r.at, what: r.what, detail: r.after, by: r.by?.name ?? null }));
}
