// Group H&S stage 7: one show pack. The show's team sets who wrote it (PSG or an outside consultant) and
// PSG's competent person; admins and the H&S leads can remove a pack (and its RAs).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { packDetail } from "@/lib/hsShow";
import { loadPack } from "../load";

export const dynamic = "force-dynamic";
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  return NextResponse.json(await packDetail(r.pack.productionId, r.me.userId, r.me.role));
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if ("consultant" in b) data.consultant = text(b.consultant, 120);
  if ("competentName" in b) data.competentName = text(b.competentName, 120);
  if ("competentQual" in b) data.competentQual = text(b.competentQual, 160);
  if ("rehearsalRoom" in b) data.rehearsalRoom = text(b.rehearsalRoom, 300); // where rehearsals are (11 Dec)
  if ("competentUserId" in b) {
    const id = b.competentUserId == null || b.competentUserId === "" ? null : Number(b.competentUserId);
    if (id !== null) {
      const u = await prisma.user.findFirst({ where: { id, role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true, email: true } });
      if (!u) return NextResponse.json({ error: "Pick someone from the staff list" }, { status: 400 });
      data.competentUserId = u.id;
      if (!("competentName" in b)) data.competentName = u.name || u.email;
    } else data.competentUserId = null;
  }
  // A new reviewer means it's reviewed again
  if ("competentUserId" in data && data.competentUserId !== r.pack.competentUserId && r.pack.reviewedAt)
    Object.assign(data, { reviewedById: null, reviewedName: null, reviewedAt: null, counterById: null, counterName: null, counterSignature: null, counterAt: null, highAgreed: false });
  await prisma.hsShowPack.update({ where: { id: r.pack.id }, data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  if (!canEdit(await hsAccess(r.me.userId, r.me.role), r.pack.companyId)) return NextResponse.json({ error: "Only admins and the H&S leads remove a show pack" }, { status: 403 });
  await prisma.hsShowPack.delete({ where: { id: r.pack.id } });
  return NextResponse.json({ ok: true });
}
