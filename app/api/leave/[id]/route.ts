// One holiday or leave request (resource planning, Dec 2026): approve or decline it (its approver or
// an admin), or cancel it (the person, while it's waiting or still to come; or whoever can decide it).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { isoOf } from "@/lib/leave";
import { ukDay } from "@/lib/dateRules";
import { canDecide, tellCancelled, tellOwner } from "@/lib/leaveServer";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireStaff();
  if ("error" in s) return s.error;
  const id = parseInt((await params).id);
  const r = Number.isInteger(id) ? await prisma.leaveRequest.findUnique({ where: { id }, include: { user: { select: { id: true, name: true } } } }) : null;
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  const mine = r.userId === s.userId;
  const decider = await canDecide(s, r.userId);
  const me = (await prisma.user.findUnique({ where: { id: s.userId }, select: { name: true } }))?.name ?? "someone";

  if (b.action === "approve" || b.action === "decline") {
    if (!decider) return bad(mine ? "Your approver decides your leave" : "Only their approver or an admin can decide this", 403);
    if (r.status !== "pending") return bad("It isn't waiting for a decision any more", 409);
    const status = b.action === "approve" ? "approved" : "declined";
    // Only while it's still waiting (two approvers at once: the first decides)
    const done = await prisma.leaveRequest.updateMany({ where: { id: r.id, status: "pending" }, data: { status, decidedById: s.userId, decidedAt: new Date(), decisionNote: note } });
    if (!done.count) return bad("Someone else has just decided it", 409);
    await tellOwner(r, status, me, note);
  } else if (b.action === "cancel") {
    if (!["pending", "approved"].includes(r.status)) return bad("It's already been declined or cancelled", 409);
    if (!mine && !decider) return bad("Only the person, their approver or an admin can cancel this", 403);
    // Past leave stays on record (an admin can still take it off)
    if (mine && !decider && r.status === "approved" && isoOf(r.startDate) <= ukDay(new Date())) return bad("Leave that's started or gone can't be cancelled here; ask your approver", 409);
    await prisma.leaveRequest.update({ where: { id: r.id }, data: { status: "cancelled", ...(mine ? {} : { decidedById: s.userId, decidedAt: new Date(), decisionNote: note }) } });
    if (mine && r.status === "approved") await tellCancelled(r);
    if (!mine) await tellOwner(r, "cancelled", me, note);
  } else return bad("Approve, decline or cancel");

  const fresh = (await prisma.leaveRequest.findUnique({ where: { id: r.id }, include: { user: { select: { id: true, name: true } }, decidedBy: { select: { name: true } } } }))!;
  return NextResponse.json({ ...fresh, startDate: isoOf(fresh.startDate), endDate: isoOf(fresh.endDate) });
}
