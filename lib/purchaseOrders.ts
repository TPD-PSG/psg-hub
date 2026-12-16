// Purchase orders (8 Dec 2026, Toby): TWS and PSG are kept apart. TWS POs keep the approval limit below;
// every PSG PO waits for Finance ("always wait for finance"), crew POs included. Finance › Purchase
// orders lists both, separately.
// TWS purchase orders and stock (decided 25 Nov 2026, defaults for Toby to review):
//   - any PSG staff can raise a PO; on submit, a PO up to the approval limit (default £250 ex VAT)
//     is approved straight away, above it waits for an admin or someone with Finance access
//   - delivering a PO adds its lines to the stock items they're linked to
//   - PO and stock costs are visible to all staff; job price and margin stay restricted
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms, canUseSpaceMaterials } from "@/lib/permissions";

export { PO_STATUS } from "@/lib/poStatus";
export const DEFAULT_PO_LIMIT = 250;

export const poTotal = (lines: { quantity: number; unitCost: number }[]) => Math.round(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0) * 100) / 100;

export async function poApprovalLimit(): Promise<number> {
  const s = await prisma.setting.findUnique({ where: { key: "poApprovalLimit" } });
  const n = Number(s?.value);
  return s && isFinite(n) && n >= 0 ? n : DEFAULT_PO_LIMIT;
}

export const canApprovePOs = (user: { role?: string; permissions?: string | null }) =>
  user.role === "admin" || (user.role === "member" && canAccess(parsePerms(user.permissions ?? null), "finance", "member") && !parsePerms(user.permissions ?? null).financeViewOnly); // view-only Finance can't approve (13 Dec 2026)

/** Value of stock booked out to each job (book-outs less returns), at the cost when it moved. */
export async function stockUsedByJob(jobIds: number[]) {
  const map = new Map<number, number>();
  if (!jobIds.length) return map;
  const moves = await prisma.stockMove.findMany({ where: { jobId: { in: jobIds }, kind: { in: ["book_out", "return"] } }, select: { jobId: true, change: true, unitCost: true } });
  for (const m of moves) map.set(m.jobId!, (map.get(m.jobId!) ?? 0) - m.change * (m.unitCost ?? 0));
  return map;
}

/** PO totals per job, for costing. */
export async function posByJob(jobIds: number[]) {
  const map = new Map<number, { status: string; total: number }[]>();
  if (!jobIds.length) return map;
  const pos = await prisma.purchaseOrder.findMany({ where: { jobId: { in: jobIds }, status: { not: "cancelled" } }, select: { jobId: true, status: true, lines: { select: { quantity: true, unitCost: true, stockItemId: true } } } });
  // Lines bought into stock aren't the job's cost yet: they count when booked out to it, so they're
  // left out here (otherwise booking them out counted them twice; audit round 2)
  for (const p of pos) map.set(p.jobId!, [...(map.get(p.jobId!) ?? []), { status: p.status, total: poTotal(p.lines.filter(l => !l.stockItemId)) }]);
  return map;
}


/** Is this company TWS (a workshop space)? Its POs keep the approval limit; everyone else's wait for Finance. */
export async function isTwsEntity(entityId: number | null | undefined) {
  if (!entityId) return false;
  const e = await prisma.entity.findUnique({ where: { id: entityId }, select: { hasSpace: true, spaceKind: true } });
  return !!e?.hasSpace && e.spaceKind === "workshop";
}
/** Where a submitted PO goes: TWS up to its limit is approved at once; everything else waits for Finance. */
export async function submitStatus(entityId: number | null | undefined, total: number): Promise<"approved" | "awaiting_approval"> {
  return (await isTwsEntity(entityId)) && total <= (await poApprovalLimit()) ? "approved" : "awaiting_approval";
}
/** The ids of all TWS companies (for the TWS / PSG split). */
export async function twsEntityIds() {
  return (await prisma.entity.findMany({ where: { hasSpace: true, spaceKind: "workshop" }, select: { id: true } })).map(e => e.id);
}

/** Tell Finance a PO is waiting for them. */
export async function tellFinanceOfPo(poId: number) {
  const { financePeople } = await import("@/lib/purchaseApproval");
  const { notify } = await import("@/lib/clientPortal");
  const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { id: true, number: true, status: true, entityId: true, crewPlanId: true, crewId: true, buildStaffId: true, supplierName: true, supplier: { select: { name: true } }, raisedBy: { select: { name: true } }, lines: { select: { quantity: true, unitCost: true } } } });
  if (!po || po.status !== "awaiting_approval") return;
  // a TWS materials PO goes only to the named approvers, once they're named (16 Dec 2026)
  const { isMaterialPo, twsApproversFor } = await import("@/lib/twsMaterialsApprovers");
  const named = isMaterialPo(po) ? await twsApproversFor(po.entityId) : null;
  await prisma.purchaseOrder.update({ where: { id: po.id }, data: { approvalAskedAt: new Date() } }); // for the Approvals page
  const side = (await isTwsEntity(po.entityId)) ? "tws" : "psg";
  await notify(named ?? await financePeople(), {
    kind: named ? "tws_materials_check" : "po_approval", title: `Approve PO ${po.number}: £${poTotal(po.lines).toFixed(2)} to ${po.supplier?.name ?? po.supplierName ?? "a supplier"}`,
    body: po.raisedBy?.name ? `Raised by ${po.raisedBy.name}` : null, link: `/finance?tab=pos&side=${side}&po=${po.id}`,
  });
}

export type PoUser = { userId: number; role: string; canApprove: boolean };
/** PSG staff only (stock and POs). With { materials: true } (stock, not POs), also a freelancer with the
 *  Materials & kit tick (15 Dec 2026); they never approve. */
export async function requirePoUser(opts: { materials?: boolean } = {}): Promise<PoUser | { error: NextResponse }> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (opts.materials && u.role === "freelancer" && canUseSpaceMaterials(u.role, u.permissions)) return { userId: Number(u.id), role: u.role, canApprove: false };
  if (u.role !== "admin" && u.role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  return { userId: Number(u.id), role: u.role, canApprove: canApprovePOs(u) };
}

export const PO_INCLUDE = {
  lines: { orderBy: { sortOrder: "asc" as const } },
  job: { select: { id: true, number: true, title: true } },
  production: { select: { id: true, name: true } },
  entity: { select: { id: true, name: true, shortName: true } },
  supplier: { select: { id: true, name: true, email: true, phone: true } },
  raisedBy: { select: { id: true, name: true } },
  approvedBy: { select: { id: true, name: true } },
  // Supplier invoices filed against it from the workshop invoice mailbox (5 Dec 2026)
  emailedInvoices: { where: { status: "filed" }, select: { id: true, invoiceNumber: true, net: true, gross: true }, orderBy: { id: "asc" as const } },
  // its share of invoices split across several things (16 Dec 2026)
  invoiceSplits: { where: { emailedInvoice: { status: "filed" } }, select: { id: true, net: true, emailedInvoice: { select: { invoiceNumber: true } } }, orderBy: { id: "asc" as const } },
};

/**
 * Raise a purchase order for a company (a draft, or submitted: approved at once up to the
 * approval limit, otherwise waiting for approval). Lines must already be checked (poLines).
 */
export async function createPurchaseOrder(o: {
  entityId: number | null; userId: number; jobId: number | null; productionId?: number | null; budgetLineId?: number | null; supplierId: number | null; supplierName: string | null; notes: string | null; submit: boolean;
  lines: { description: string; quantity: number; unit: string | null; unitCost: number; stockItemId: number | null; sortOrder: number }[];
}) {
  const { newNumber, retryOnNumberClash } = await import("@/lib/quoteData");
  const total = poTotal(o.lines);
  const status = !o.submit ? "draft" : await submitStatus(o.entityId, total);
  const po = await retryOnNumberClash(async () => prisma.purchaseOrder.create({
    data: {
      number: await newNumber("PO"), entityId: o.entityId, jobId: o.jobId, productionId: o.productionId ?? null, budgetLineId: o.budgetLineId ?? null, supplierId: o.supplierId, supplierName: o.supplierName, status,
      notes: o.notes, raisedById: o.userId, approvedAt: status === "approved" ? new Date() : null,
      lines: { create: o.lines },
    },
    include: PO_INCLUDE,
  }));
  if (status === "awaiting_approval") await tellFinanceOfPo(po.id).catch(e => console.error("[PO] tell Finance", e instanceof Error ? e.message : e));
  if (po.budgetLineId) await (await import("@/lib/poBudget")).syncPoBudget(po.id);
  return { ...po, total };
}

type LineIn = { description?: unknown; quantity?: unknown; unit?: unknown; unitCost?: unknown; stockItemId?: unknown };
/** Check PO lines; stock items must belong to the same company. */
export async function poLines(raw: unknown, entityId: number | null): Promise<{ lines: { description: string; quantity: number; unit: string | null; unitCost: number; stockItemId: number | null; sortOrder: number }[] } | { error: string }> {
  if (!Array.isArray(raw)) return { error: "Add at least one line" };
  const lines = [];
  for (const [i, l] of (raw as LineIn[]).entries()) {
    const description = typeof l.description === "string" ? l.description.trim() : "";
    if (!description) continue;
    const quantity = Number(l.quantity ?? 1), unitCost = Number(l.unitCost ?? 0);
    if (!isFinite(quantity) || quantity <= 0) return { error: `Line ${i + 1}: quantity must be more than 0` };
    if (!isFinite(unitCost) || unitCost < 0) return { error: `Line ${i + 1}: price can't be negative` };
    let stockItemId: number | null = null;
    if (l.stockItemId != null && l.stockItemId !== "") {
      stockItemId = Number(l.stockItemId);
      if (!(await prisma.stockItem.count({ where: { id: stockItemId, entityId: entityId ?? -1 } }))) return { error: `Line ${i + 1}: unknown stock item` };
    }
    lines.push({ description: description.slice(0, 200), quantity, unit: typeof l.unit === "string" && l.unit.trim() ? l.unit.trim().slice(0, 20) : null, unitCost, stockItemId, sortOrder: i });
  }
  if (!lines.length) return { error: "Add at least one line" };
  return { lines };
}
