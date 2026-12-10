// Group H&S stage 2: write the draft version of the policy, or throw the draft away.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hsAccess } from "@/lib/hsPolicy";
import { SECTIONS } from "@/lib/hsPolicyCore";
import { hsStaff } from "../../../staff";

async function draftFor(idParam: string) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  if (!(await hsAccess(me.userId, me.role)).groupLead) return NextResponse.json({ error: "Only admins and the H&S leads write the policy" }, { status: 403 });
  const v = await prisma.hsPolicyVersion.findUnique({ where: { id: Number(idParam) || 0 }, select: { id: true, status: true } });
  if (!v) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (v.status !== "draft") return NextResponse.json({ error: "An issued version can't be changed: start a new version" }, { status: 409 });
  return v;
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await draftFor((await params).id);
  if (v instanceof NextResponse) return v;
  const b = await req.json().catch(() => ({}));
  const data: Record<string, string | null> = {};
  for (const s of SECTIONS) if (s.key in b) data[s.key] = typeof b[s.key] === "string" && b[s.key].trim() ? b[s.key].slice(0, 40000) : null;
  await prisma.hsPolicyVersion.update({ where: { id: v.id }, data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await draftFor((await params).id);
  if (v instanceof NextResponse) return v;
  await prisma.hsPolicyVersion.delete({ where: { id: v.id } });
  return NextResponse.json({ ok: true });
}
