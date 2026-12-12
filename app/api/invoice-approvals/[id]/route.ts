// Approve or query one supplier invoice (6 Dec 2026). Its budget owner, its show's team, Finance or an
// admin. POST { action: "approve" | "query", note? }; Finance also: { action: "again", note? } (put a
// queried one back to its owner, with Finance's answer) and { action: "pass", userId } (ask someone
// else to approve it).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { financeLevel } from "@/lib/permissions";
import { approveWithinLimit, askForApproval, mayApprove, okWords, tellFinanceOfQuery } from "@/lib/purchaseApproval";
import { logInvoice } from "@/lib/invoiceHistory";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string; permissions?: string | null; name?: string | null };
  const user = { id: Number(u.id), role: u.role ?? "", permissions: u.permissions ?? null };
  const finance = financeLevel(user.role, user.permissions) === "full"; // view-only Finance can't send back or pass on
  const asOwner = !finance; // budget owners approve their own invoices up to the budget-owner limit (13 Dec 2026)
  const id = Number((await params).id);
  const inv = Number.isInteger(id) ? await prisma.companyInvoice.findUnique({ where: { id }, select: { id: true, type: true, status: true, approval: true, approverId: true, approveProductionId: true } }) : null;
  if (!inv || inv.type !== "purchase") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await mayApprove(user, inv, { act: true }))) return NextResponse.json({ error: "It's not yours to approve" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null;
  if (inv.status === "void") return NextResponse.json({ error: "It's been voided, so there's nothing to approve" }, { status: 409 });
  let detail = "";

  if (b.action === "approve") {
    if (inv.approval === "approved") return NextResponse.json({ error: "It's already approved" }, { status: 409 });
    const r = await approveWithinLimit(inv.id, user, note, { asOwner });
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 403 });
    detail = r.result === "approved" ? "Approved" : okWords(r.limit);
  } else if (b.action === "query") {
    if (inv.approval === "approved") return NextResponse.json({ error: "It's already approved" }, { status: 409 });
    if (!note) return NextResponse.json({ error: "Say what's wrong with it, so Finance can sort it out" }, { status: 400 });
    await prisma.companyInvoice.update({ where: { id: inv.id }, data: { approval: "queried", approvalNote: note } });
    const me = await prisma.user.findUnique({ where: { id: user.id }, select: { name: true } });
    await tellFinanceOfQuery(inv.id, me?.name ?? "Someone", note).catch(() => {});
    detail = "Queried";
  } else if (b.action === "again") {
    if (!finance) return NextResponse.json({ error: "Only Finance can send it back" }, { status: 403 });
    if (inv.approval !== "queried") return NextResponse.json({ error: "It hasn't been queried" }, { status: 409 });
    await prisma.companyInvoice.update({ where: { id: inv.id }, data: { approval: "waiting", approvalNote: note, okById: null, okAt: null } });
    await askForApproval(inv.id).catch(() => {});
    detail = "Sent back for approval";
  } else if (b.action === "pass") {
    if (!finance) return NextResponse.json({ error: "Only Finance can pass it to someone else" }, { status: 403 });
    if (inv.approval === "approved") return NextResponse.json({ error: "It's already approved" }, { status: 409 });
    const to = Number(b.userId);
    const who = Number.isInteger(to) ? await prisma.user.findFirst({ where: { id: to, deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true } }) : null;
    if (!who) return NextResponse.json({ error: "Pick someone at PSG to approve it" }, { status: 400 });
    await prisma.companyInvoice.update({ where: { id: inv.id }, data: { approval: "waiting", approverId: who.id, approveProductionId: null, okById: null, okAt: null, ...(note ? { approvalNote: note } : {}) } });
    await askForApproval(inv.id).catch(() => {});
    const name = (await prisma.user.findUnique({ where: { id: who.id }, select: { name: true } }))?.name;
    detail = `Passed to ${name ?? "someone else"} to approve`;
  } else {
    return NextResponse.json({ error: "Approve or query it" }, { status: 400 });
  }
  await logInvoice(inv.id, "approval", user.id, { detail: note ? `${detail}: ${note}` : detail });
  const out = await prisma.companyInvoice.findUnique({ where: { id: inv.id }, select: { id: true, approval: true, approvalNote: true, approverId: true, approvedById: true, approvedAt: true } });
  return NextResponse.json(out);
}
