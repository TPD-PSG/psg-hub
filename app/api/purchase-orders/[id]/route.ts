// Move a purchase order on: submit, approve, send back, mark ordered, mark delivered (stock goes
// up), cancel, tick "in Sage", or edit/delete while it's a draft. PSG POs always wait for Finance;
// TWS ones keep their approval limit (8 Dec 2026). Whoever raised it is told when it's decided.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePoUser, PO_INCLUDE, poLines, poTotal, submitStatus, tellFinanceOfPo, isTwsEntity } from "@/lib/purchaseOrders";
import { notify } from "@/lib/clientPortal";
import { canSeeCompanyRecord } from "@/lib/spaces";

const load = (id: number) => prisma.purchaseOrder.findUnique({ where: { id }, include: PO_INCLUDE });
const done = async (id: number) => { const po = await load(id); return NextResponse.json({ ...po, total: poTotal(po!.lines) }); };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requirePoUser();
  if ("error" in u) return u.error;
  const id = parseInt((await params).id);
  const po = await load(id);
  if (!po) return bad("Not found", 404);
  if (!(await canSeeCompanyRecord({ id: u.userId, role: u.role }, po.entityId))) return bad("This space isn't yours", 403);
  const body = await req.json().catch(() => ({}));
  const action = body.action as string;
  const now = new Date();

  if (action === "edit") {
    if (po.status !== "draft") return bad("Only a draft can be edited");
    const data: Record<string, unknown> = {};
    if ("lines" in body) {
      const l = await poLines(body.lines, po.entityId);
      if ("error" in l) return bad(l.error);
      await prisma.purchaseOrderLine.deleteMany({ where: { poId: id } });
      data.lines = { create: l.lines };
    }
    if ("supplierId" in body) data.supplierId = body.supplierId ? Number(body.supplierId) : null;
    if ("supplierName" in body) data.supplierName = typeof body.supplierName === "string" && body.supplierName.trim() ? body.supplierName.trim() : null;
    if ("jobId" in body) {
      const jobId = body.jobId ? Number(body.jobId) : null;
      if (jobId && !(await prisma.job.count({ where: { id: jobId, entityId: po.entityId ?? -1 } }))) return bad("Pick one of this company's jobs");
      data.jobId = jobId;
    }
    if ("notes" in body) data.notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;
    await prisma.purchaseOrder.update({ where: { id }, data });
    return done(id);
  }
  if (action === "submit") {
    if (po.status !== "draft") return bad("This PO has already been submitted");
    if (!po.supplierId && !po.supplierName) return bad("Who is it from? Pick or type the supplier");
    if (!po.lines.length) return bad("Add at least one line");
    const status = await submitStatus(po.entityId, poTotal(po.lines));
    await prisma.purchaseOrder.update({ where: { id }, data: status === "approved" ? { status, approvedAt: now, sentBackNote: null } : { status, sentBackNote: null } });
    if (status === "awaiting_approval") await tellFinanceOfPo(id).catch(() => null);
    return done(id);
  }
  if (action === "approve" || action === "send_back") {
    if (!u.canApprove) return bad("Only admins or Finance can approve purchase orders", 403);
    if (po.status !== "awaiting_approval") return bad("This PO isn't waiting for approval");
    const side = (await isTwsEntity(po.entityId)) ? "tws" : "psg";
    const what = `PO ${po.number}: £${poTotal(po.lines).toFixed(2)} to ${po.supplier?.name ?? po.supplierName ?? "the supplier"}`;
    if (action === "approve") {
      await prisma.purchaseOrder.update({ where: { id }, data: { status: "approved", approvedAt: now, approvedById: u.userId, sentBackNote: null } });
      if (po.raisedById && po.raisedById !== u.userId) await notify([po.raisedById], { kind: "po_decided", title: `${what} is approved`, link: po.crewPlanId ? `/crew/bookings/${po.crewPlanId}#people` : `/finance?tab=pos&side=${side}&po=${id}` }).catch(() => null);
      // A crew booking's PO: the PM can now confirm them; the freelancer can invoice against it
      if (po.crewPlanId && po.crewId) {
        const plan = await prisma.crewPlan.findUnique({ where: { id: po.crewPlanId }, select: { name: true, pmId: true, createdById: true } });
        const pm = plan?.pmId ?? plan?.createdById;
        if (pm && pm !== po.raisedById && pm !== u.userId) await notify([pm], { kind: "po_decided", title: `${what} is approved: ready to confirm`, body: plan?.name ?? null, link: `/crew/bookings/${po.crewPlanId}#people` }).catch(() => null);
        const crew = await prisma.crew.findUnique({ where: { id: po.crewId }, select: { userId: true } });
        if (crew?.userId) await notify([crew.userId], { kind: "crew_booking", title: `Your purchase order ${po.number}: £${poTotal(po.lines).toFixed(2)}${plan ? ` for ${plan.name}` : ""}`, body: "Send your invoice against it in the crew app, under Earnings.", link: "/crew-app/earnings" }).catch(() => null);
      }
    } else {
      const why = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;
      if (!why) return bad("Say why it's going back");
      await prisma.purchaseOrder.update({ where: { id }, data: { status: "draft", sentBackNote: why, notes: [po.notes, `Sent back: ${why}`].filter(Boolean).join("\n") } });
      const to = [po.raisedById, ...(po.crewPlanId ? [(await prisma.crewPlan.findUnique({ where: { id: po.crewPlanId }, select: { pmId: true } }))?.pmId] : [])].filter((x): x is number => !!x && x !== u.userId);
      if (to.length) await notify(to, { kind: "po_decided", title: `${what} was sent back`, body: why, link: po.crewPlanId ? `/crew/bookings/${po.crewPlanId}#people` : `/finance?tab=pos&side=${side}&po=${id}` }).catch(() => null);
    }
    return done(id);
  }
  if (action === "order") {
    if (po.status !== "approved") return bad("Only an approved PO can be marked as ordered");
    await prisma.purchaseOrder.update({ where: { id }, data: { status: "ordered", orderedAt: now } });
    return done(id);
  }
  if (action === "deliver") {
    if (po.status !== "approved" && po.status !== "ordered") return bad("Only an approved or ordered PO can be marked as delivered");
    // Delivered lines linked to stock items top the stock up (and set the item's latest cost).
    // Only the request that actually moves it to "delivered" adds the stock, so a double-click
    // or retry can't deliver twice (audit round 2).
    const moved = await prisma.$transaction(async tx => {
      const r = await tx.purchaseOrder.updateMany({ where: { id, status: { in: ["approved", "ordered"] } }, data: { status: "delivered", deliveredAt: now, orderedAt: po.orderedAt ?? now } });
      if (!r.count) return false;
      for (const l of po.lines.filter(x => x.stockItemId)) {
        await tx.stockMove.create({ data: { itemId: l.stockItemId!, change: l.quantity, kind: "delivery", poId: id, unitCost: l.unitCost, note: po.number, userId: u.userId } });
        await tx.stockItem.update({ where: { id: l.stockItemId! }, data: { quantity: { increment: l.quantity }, ...(l.unitCost > 0 ? { unitCost: l.unitCost } : {}) } });
      }
      return true;
    });
    if (!moved) return bad("This PO has already been marked as delivered", 409);
    return done(id);
  }
  if (action === "cancel") {
    if (po.status === "delivered" || po.status === "cancelled") return bad("This PO can't be cancelled now");
    // A freelancer's crew PO (11 Dec 2026): not once they've invoiced against it, and it stays
    // cancelled when the booking changes (until the PM sends them for a PO again)
    if (po.crewPlanId) {
      const { invoicedOn } = await import("@/lib/freelancerPos");
      if (((await invoicedOn([id])).get(id) ?? 0) > 0) return bad("They've invoiced against this PO, so it can't be cancelled");
    }
    await prisma.purchaseOrder.update({ where: { id }, data: { status: "cancelled", ...(po.crewPlanId ? { cancelledByHandAt: now } : {}) } });
    return done(id);
  }
  if (action === "reopen") {
    // Bring back a freelancer's crew PO cancelled by hand: it's worked out again from the booking
    if (!po.crewPlanId || !po.crewId || po.status !== "cancelled") return bad("Only a cancelled crew PO can be brought back");
    const { syncFreelancerPos } = await import("@/lib/freelancerPos");
    await syncFreelancerPos(po.crewPlanId, { ask: [po.crewId] });
    const after = await prisma.purchaseOrder.findUnique({ where: { id }, select: { status: true } });
    if (after?.status === "cancelled") return bad("They're no longer on that booking, so there's nothing to bring back");
    return done(id);
  }
  if (action === "sage") {
    if (!u.canApprove) return bad("Only admins or Finance can mark POs as in Sage", 403);
    if (po.status !== "delivered") return bad("Mark it delivered first");
    await prisma.purchaseOrder.update({ where: { id }, data: { inSage: !!body.inSage } });
    return done(id);
  }
  return bad("Unknown action");
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requirePoUser();
  if ("error" in u) return u.error;
  const id = parseInt((await params).id);
  const po = await prisma.purchaseOrder.findUnique({ where: { id }, select: { status: true, entityId: true } });
  if (!po) return bad("Not found", 404);
  if (!(await canSeeCompanyRecord({ id: u.userId, role: u.role }, po.entityId))) return bad("This space isn't yours", 403);
  if (po.status !== "draft") return bad("Only a draft can be deleted (cancel it instead)");
  await prisma.purchaseOrder.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
