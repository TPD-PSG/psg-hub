// Group H&S stage 4: change a ticket type (name, what it recognises), or archive it (off the matrix
// and no longer needed for anything; the tickets themselves are kept).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cleanTypeInput } from "@/lib/hsTrainingCore";
import { trainingEditor } from "../../edit";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await trainingEditor();
  if (me instanceof NextResponse) return me;
  const id = Number((await ctx.params).id);
  const t = Number.isInteger(id) ? await prisma.hsTicketType.findUnique({ where: { id } }) : null;
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (typeof b.archived === "boolean" && Object.keys(b).length === 1) {
    await prisma.hsTicketType.update({ where: { id }, data: { archived: b.archived } });
    return NextResponse.json({ ok: true });
  }
  const v = cleanTypeInput(b);
  if ("error" in v) return NextResponse.json(v, { status: 400 });
  const clash = await prisma.hsTicketType.findFirst({ where: { name: v.name, id: { not: id } } });
  if (clash) return NextResponse.json({ error: `There's already a ticket called ${v.name}` }, { status: 409 });
  await prisma.hsTicketType.update({ where: { id }, data: v });
  return NextResponse.json({ ok: true });
}
