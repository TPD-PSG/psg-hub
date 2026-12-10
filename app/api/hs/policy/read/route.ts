// Group H&S stage 2: the signed-in staff member has read and signs the policy in force.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentPolicy } from "@/lib/hsPolicy";
import { hsStaff } from "../../staff";

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const b = await req.json().catch(() => ({}));
  const current = await currentPolicy();
  if (!current) return NextResponse.json({ error: "There's no policy in force to sign" }, { status: 409 });
  if (b.versionId !== current.id) return NextResponse.json({ error: "A newer version has been issued: read that one" }, { status: 409 });
  if (b.confirm !== true) return NextResponse.json({ error: "Tick to say you've read it" }, { status: 400 });
  const user = await prisma.user.findUnique({ where: { id: me.userId }, select: { name: true } });
  await prisma.hsPolicyRead.upsert({ where: { versionId_userId: { versionId: current.id, userId: me.userId } }, update: {}, create: { versionId: current.id, userId: me.userId, name: user?.name ?? me.name } });
  return NextResponse.json({ ok: true });
}
