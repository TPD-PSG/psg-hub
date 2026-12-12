// Purchase approval (6 Dec 2026): every supplier invoice is approved by its budget owner ("we got
// this") before Finance pays it. The owner is:
//   PO          → whoever raised the PO, else the job's PM
//   job         → the job's PM
//   show budget → anyone on the show's team
//   rentals crew → whoever set up the hire
//   overhead, or no owner found → Finance (anyone with the Finance section)
// Admins and Finance can approve any of them. A query goes back to Finance with the owner's note.
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { fmtMoney } from "@/lib/format";
import { approversFor, loadRules } from "@/lib/approvalLimits";
import { approvalOutcome, money, type Person } from "@/lib/approvalLimitsCore";

export const APPROVAL = { waiting: "Waiting approval", approved: "Approved", queried: "Queried" } as const;
export type Approval = keyof typeof APPROVAL;

export type Owner = { approverId: number | null; approveProductionId: number | null };

/** Who approves an invoice filed against a PO. */
export async function ownerOfPo(poId: number): Promise<Owner> {
  const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { raisedById: true, job: { select: { pmUserId: true } } } });
  return { approverId: po?.raisedById ?? po?.job?.pmUserId ?? null, approveProductionId: null };
}
/** Who approves an invoice filed against a job. */
export async function ownerOfJob(jobId: number): Promise<Owner> {
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { pmUserId: true } });
  return { approverId: job?.pmUserId ?? null, approveProductionId: null };
}
/** A show's team approves its invoices (Finance if it has no team). */
export async function ownerOfShow(productionId: number): Promise<Owner> {
  const team = await prisma.productionTeam.count({ where: { productionId } });
  return { approverId: null, approveProductionId: team ? productionId : null };
}

/** Is this person allowed to approve or query it? */
export async function mayApprove(user: { id: number; role: string; permissions?: string | null }, inv: { approverId: number | null; approveProductionId: number | null }, opts: { act?: boolean } = {}) {
  if (user.role === "admin") return true;
  if (user.role !== "member") return false;
  // Finance can see any of them; "view only" Finance can't act on one that isn't theirs (6 Dec 2026)
  const p = parsePerms(user.permissions ?? null);
  if (canAccess(p, "finance", user.role) && !(opts.act && p.financeViewOnly)) return true;
  if (inv.approverId === user.id) return true;
  if (inv.approveProductionId) return !!(await prisma.productionTeam.findFirst({ where: { productionId: inv.approveProductionId, userId: user.id }, select: { id: true } }));
  return false;
}

/** Everyone with the Finance section (admins included). */
export async function financePeople(): Promise<number[]> {
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
  return users.filter(u => u.role === "admin" || canAccess(parsePerms(u.permissions), "finance", u.role)).map(u => u.id);
}

/** Who's asked to approve it: its owner, its show's team, or Finance. */
export async function approversOf(inv: { approverId: number | null; approveProductionId: number | null }): Promise<{ ids: number[]; finance: boolean }> {
  if (inv.approverId) {
    const u = await prisma.user.findUnique({ where: { id: inv.approverId }, select: { deactivatedAt: true } });
    if (u && !u.deactivatedAt) return { ids: [inv.approverId], finance: false };
  }
  if (inv.approveProductionId) {
    const team = await prisma.productionTeam.findMany({ where: { productionId: inv.approveProductionId, user: { deactivatedAt: null } }, select: { userId: true } });
    if (team.length) return { ids: team.map(t => t.userId), finance: false };
  }
  return { ids: await financePeople(), finance: true };
}

/** Ask its approvers to look at it. */
export async function askForApproval(invoiceId: number) {
  const inv = await prisma.companyInvoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, party: true, reference: true, netAmount: true, vatAmount: true, forWhat: true, approverId: true, approveProductionId: true, approval: true, typedById: true, okById: true },
  });
  if (!inv || inv.approval !== "waiting") return;
  await prisma.companyInvoice.update({ where: { id: inv.id }, data: { approvalAskedAt: new Date() } }); // for the Approvals page
  // OK'd already by someone whose limit didn't cover it, or Finance's to approve: only people whose limit
  // covers it (13 Dec 2026), never the person who typed it in
  const own = inv.okById ? { ids: [] as number[], finance: true } : await approversOf(inv);
  let ids = own.ids;
  if (own.finance) {
    const covered = await approversFor(inv.netAmount + inv.vatAmount, [inv.typedById, inv.okById]);
    ids = covered.length ? covered : (await financePeople()).filter(id => id !== inv.typedById && id !== inv.okById);
  }
  await notify(ids, {
    title: `Approve ${inv.party}'s invoice${inv.reference ? ` ${inv.reference}` : ""} · ${fmtMoney(inv.netAmount + inv.vatAmount)}`,
    body: inv.forWhat ? `For ${inv.forWhat}. Check it's right before Finance pays it.` : "Check it's right before Finance pays it.",
    link: "/approve-invoices",
    kind: "invoice_approval",
  });
}

/** Tell Finance an owner has queried an invoice. */
export async function tellFinanceOfQuery(invoiceId: number, by: string, note: string) {
  const inv = await prisma.companyInvoice.findUnique({ where: { id: invoiceId }, select: { party: true, reference: true, netAmount: true, vatAmount: true } });
  if (!inv) return;
  await notify(await financePeople(), {
    title: `${by} queried ${inv.party}'s invoice${inv.reference ? ` ${inv.reference}` : ""} · ${fmtMoney(inv.netAmount + inv.vatAmount)}`,
    body: note,
    link: "/finance?tab=purchase&status=approval",
    kind: "invoice_queried",
  });
}

/** Record an approval. A show spend item it came from is marked approved too (if it wasn't). */
export async function approve(invoiceId: number, userId: number, note: string | null) {
  const inv = await prisma.companyInvoice.update({
    where: { id: invoiceId },
    data: { approval: "approved", approvedById: userId, approvedAt: new Date(), approvalNote: note },
    select: { expenseId: true },
  });
  if (inv.expenseId) {
    const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    await prisma.expense.updateMany({ where: { id: inv.expenseId, approvedBy: null }, data: { approvedBy: me?.name ?? "Hub", approvedDate: new Date(), approvalMethod: "Hub invoice approval" } });
  }
}

/**
 * Approval limits (13 Dec 2026): approves it if this person's limit covers it; if not, records their OK
 * and asks someone whose limit does. Refuses people with no limit set, the person who typed it in, and a
 * second OK from the same person. asOwner: approving as its budget owner rather than as Finance.
 */
export async function approveWithinLimit(invoiceId: number, user: Person, note: string | null, opts: { asOwner?: boolean } = {}):
  Promise<{ result: "approved" } | { result: "ok"; limit: number } | { error: string }> {
  const inv = await prisma.companyInvoice.findUnique({ where: { id: invoiceId }, select: { netAmount: true, vatAmount: true, typedById: true, okById: true } });
  if (!inv) return { error: "Not found" };
  const total = Math.round((inv.netAmount + inv.vatAmount) * 100) / 100;
  const out = approvalOutcome(await loadRules(), user, total, { madeBy: inv.typedById, okBy: inv.okById, asOwner: opts.asOwner, what: "this invoice" });
  if (out.result === "refused") return { error: out.error };
  if (out.result === "approved") { await approve(invoiceId, user.id, note); return { result: "approved" }; }
  await prisma.companyInvoice.update({ where: { id: invoiceId }, data: { okById: user.id, okAt: new Date(), ...(note ? { approvalNote: note } : {}) } });
  await askForApproval(invoiceId).catch(() => {});
  return { result: "ok", limit: out.limit };
}

/** In words, for the log: an OK that still needs someone whose limit covers it. */
export const okWords = (limit: number) => `OK'd (their approval limit is ${money(limit)}): waiting for someone whose limit covers it`;
