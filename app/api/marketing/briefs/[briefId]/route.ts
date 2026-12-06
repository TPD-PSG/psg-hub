// Take back a brief before the bot has used it (its writer or an admin).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, { params }: { params: Promise<{ briefId: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const id = Number((await params).briefId);
  const brief = Number.isInteger(id) ? await prisma.marketingBrief.findUnique({ where: { id }, select: { createdById: true, usedAt: true } }) : null;
  if (!brief) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (brief.createdById !== m.userId && !m.admin) return NextResponse.json({ error: "Only the person who wrote it, or an admin, can remove a brief" }, { status: 403 });
  if (brief.usedAt) return NextResponse.json({ error: "The bot has already drafted from this brief" }, { status: 409 });
  await prisma.marketingBrief.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
