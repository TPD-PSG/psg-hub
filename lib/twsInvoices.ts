// Replacing TeamTrack, TWS stage part d (7 Dec 2026): the TWS freelancer invoices screen. Invoices TWS
// freelancers send TWS, checked against their booking and TWS PO. Toby's answers: no PO = send back;
// approved by the workshop managers, then Finance pays them. Kept apart from PSG's invoices: only TWS's
// own (this space's company) are listed.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { approveWithinLimit, okWords } from "@/lib/purchaseApproval";
import { logInvoice } from "@/lib/invoiceHistory";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** TWS freelancer invoices for this workshop: against a TWS PO, or from a TWS freelancer with no PO. */
export async function twsInvoices(entityId: number) {
  const [pos, suppliers] = await Promise.all([
    prisma.purchaseOrder.findMany({ where: { entityId, buildStaffId: { not: null } }, select: { id: true, number: true, buildStaffId: true, lines: { select: { quantity: true, unitCost: true } } } }),
    prisma.supplier.findMany({ where: { crewMember: { staffProfiles: { some: { entityId } } } }, select: { id: true } }),
  ]);
  const rows = await prisma.companyInvoice.findMany({
    where: {
      type: "purchase", entityId, status: { not: "void" },
      OR: [{ purchaseOrderId: { in: pos.map(p => p.id) } }, { purchaseOrderId: null, supplierId: { in: suppliers.map(x => x.id) } }],
    },
    select: { id: true, reference: true, party: true, netAmount: true, vatAmount: true, createdAt: true, status: true, approval: true, approvalNote: true, approvedById: true, fileName: true, purchaseOrderId: true },
    orderBy: { createdAt: "desc" }, take: 200,
  });
  const onPo = pos.length ? await prisma.companyInvoice.groupBy({ by: ["purchaseOrderId"], where: { purchaseOrderId: { in: pos.map(p => p.id) }, type: "purchase", status: { not: "void" } }, _sum: { netAmount: true } }) : [];
  const usedPos = pos.filter(p => rows.some(r => r.purchaseOrderId === p.id));
  const bookings = await prisma.buildStaff.findMany({ where: { id: { in: usedPos.map(p => p.buildStaffId!) } }, select: { id: true, job: { select: { id: true, number: true, title: true } }, weeks: { select: { invoiceId: true, workedDays: true } } } });
  const approvers = await prisma.user.findMany({ where: { id: { in: rows.map(r => r.approvedById).filter((x): x is number => !!x) } }, select: { id: true, name: true } });
  return rows.map(r => {
    const po = pos.find(p => p.id === r.purchaseOrderId) ?? null, bk = po ? bookings.find(b => b.id === po.buildStaffId) : null;
    const poTotal = po ? r2(po.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0)) : null;
    const used = po ? r2(onPo.find(x => x.purchaseOrderId === po.id)?._sum.netAmount ?? 0) : null;
    const daysOnIt = bk ? bk.weeks.filter(w => w.invoiceId === r.id).reduce((s, w) => s + (w.workedDays ?? 0), 0) : null;
    const checks: string[] = [];
    if (!po) checks.push("No TWS PO: send it back");
    else if (used! > poTotal! + 0.005) checks.push(`£${r2(used! - poTotal!).toFixed(2)} over the PO`);
    if (po && !daysOnIt) checks.push("Not made from confirmed days");
    return {
      id: r.id, reference: r.reference, freelancer: r.party, net: r.netAmount, vat: r.vatAmount, sent: r.createdAt.toISOString(),
      job: bk ? { id: bk.job.id, label: `${bk.job.number} ${bk.job.title}` } : null, po: po ? { number: po.number, total: poTotal, invoiced: used } : null, days: daysOnIt,
      approval: r.approval ?? "waiting", approvedBy: approvers.find(u => u.id === r.approvedById)?.name ?? null, note: r.approvalNote, paid: r.status === "paid", file: !!r.fileName,
      checks, ok: checks.length === 0,
    };
  });
}

/** A workshop manager approves one (Finance then pays it) or sends it back to the freelancer. */
export async function actOnTwsInvoice(entityId: number, invoiceId: number, userId: number, action: "approve" | "send_back", note: string | null) {
  const inv = await prisma.companyInvoice.findFirst({
    where: { id: invoiceId, entityId, type: "purchase", status: { not: "void" } },
    select: { id: true, reference: true, status: true, approval: true, purchaseOrderId: true, supplierId: true },
  });
  if (!inv || !(await twsInvoices(entityId)).some(x => x.id === invoiceId)) return { error: "Not found", status: 404 };
  if (inv.status === "paid") return { error: "It's already paid", status: 409 };
  if (action === "approve") {
    if (!inv.purchaseOrderId) return { error: "It has no TWS PO: send it back instead", status: 400 };
    // Within their approval limit (13 Dec 2026): over it, their OK waits for someone whose limit covers it
    const role = (await prisma.user.findUnique({ where: { id: userId }, select: { role: true } }))?.role ?? "";
    const r = await approveWithinLimit(inv.id, { id: userId, role }, note, { asOwner: true });
    if ("error" in r) return { error: r.error, status: 403 };
    await logInvoice(inv.id, "approved", userId, { detail: r.result === "approved" ? "Approved by a workshop manager on the TWS invoices screen" : okWords(r.limit) }).catch(() => null);
    return { ok: true as const, waiting: r.result === "ok" };
  }
  if (!note) return { error: "Say why it's going back", status: 400 };
  await prisma.companyInvoice.update({ where: { id: inv.id }, data: { approval: "queried", approvalNote: `Sent back: ${note}`.slice(0, 500) } });
  // The confirmed days on it can be invoiced again
  await prisma.buildStaffWeek.updateMany({ where: { invoiceId: inv.id }, data: { invoiceId: null } });
  await prisma.companyInvoice.update({ where: { id: inv.id }, data: { status: "void" } });
  await logInvoice(inv.id, "voided", userId, { detail: `Sent back to the freelancer by a workshop manager: ${note}` }).catch(() => null);
  const login = inv.supplierId ? (await prisma.crew.findFirst({ where: { supplierId: inv.supplierId }, select: { userId: true } }))?.userId : null;
  if (login) await notify([login], { kind: "crew_booking", title: `TWS sent back your invoice${inv.reference ? ` ${inv.reference}` : ""}`, body: note, link: "/crew-app/earnings" }).catch(() => null);
  return { ok: true as const };
}
