// One Friday offers email (stage 5). PATCH { subject?, intro?, status? }: approved (named approvers
// only) goes out at its time; draft takes it back; cancelled stops it (before it's started). DELETE: a draft.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { approversOf } from "@/lib/rentalEmail";
import { emailOut } from "@/lib/rentalEmailApi";
import { emailInput } from "@/lib/rentalEmailCore";

const load = (id: number) => (Number.isInteger(id) ? prisma.rentalEmail.findUnique({ where: { id }, select: { id: true, entityId: true, status: true, sendAt: true } }) : null);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const e = await load(parseInt((await params).id));
  if (!e) return notFound();
  const a = await staffForEntity(e.entityId);
  if ("error" in a) return a.error;
  return NextResponse.json({ email: await emailOut(e.id) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const e = await load(parseInt((await params).id));
  if (!e) return notFound();
  const a = await staffForEntity(e.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const f = emailInput(b);
  if ("error" in f) return bad(f.error);
  const data: Record<string, unknown> = { ...f };
  if (["sending", "sent", "cancelled"].includes(e.status)) return bad(e.status === "cancelled" ? "This email was cancelled" : "This email has already gone out", 409);
  if (e.status === "approved" && (f.subject || f.intro) && b.status !== "draft") return bad("Put it back to draft to change it", 409);
  if ("status" in b) {
    if (!["approved", "draft", "cancelled"].includes(b.status)) return bad("Approve it, back to draft, or cancel");
    if (b.status === "approved") {
      if (!(await approversOf(e.entityId)).includes(a.user.userId)) return bad("Only the Friday email's approvers can approve it", 403);
      data.approvedById = a.user.userId; data.approvedAt = new Date();
    } else { data.approvedById = null; data.approvedAt = null; }
    data.status = b.status;
  }
  await prisma.rentalEmail.update({ where: { id: e.id }, data });
  return NextResponse.json({ email: await emailOut(e.id) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const e = await load(parseInt((await params).id));
  if (!e) return notFound();
  const a = await staffForEntity(e.entityId);
  if ("error" in a) return a.error;
  if (e.status !== "draft" && e.status !== "cancelled") return bad("Only a draft can be deleted", 409);
  await prisma.rentalEmail.delete({ where: { id: e.id } });
  return NextResponse.json({ ok: true });
}
