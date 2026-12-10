// Group H&S stage 6: I was at this toolbox talk (signed on my phone or in the Hub).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hsStaff } from "../../../staff";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const id = Number((await ctx.params).id);
  const a = Number.isInteger(id) ? await prisma.hsToolboxAttendee.findUnique({ where: { talkId_userId: { talkId: id, userId: me.userId } } }) : null;
  if (!a) return NextResponse.json({ error: "You're not down as being at this talk" }, { status: 404 });
  if (!a.signedAt) await prisma.hsToolboxAttendee.update({ where: { id: a.id }, data: { signedAt: new Date(), via: "hub" } });
  return NextResponse.json({ ok: true });
}
