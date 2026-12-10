// Group H&S stage 4: change a staff ticket (renewed: a new expiry date) or remove it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readDate, trainingEditor } from "../../edit";

type Ctx = { params: Promise<{ id: string }> };
async function find(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) ? prisma.hsTicket.findUnique({ where: { id }, select: { id: true } }) : null;
}

export async function PATCH(req: Request, ctx: Ctx) {
  const me = await trainingEditor();
  if (me instanceof NextResponse) return me;
  const t = await find(ctx);
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const data: { title?: string | null; number?: string | null; issuedAt?: Date | null; expiresAt?: Date | null } = {};
  for (const k of ["issuedAt", "expiresAt"] as const) if (k in b) {
    const d = readDate(b[k]);
    if (d === "bad") return NextResponse.json({ error: "Dates are day, month and year" }, { status: 400 });
    data[k] = d;
  }
  if ("title" in b) data.title = typeof b.title === "string" && b.title.trim() ? b.title.trim().slice(0, 120) : null;
  if ("number" in b) data.number = typeof b.number === "string" && b.number.trim() ? b.number.trim().slice(0, 60) : null;
  await prisma.hsTicket.update({ where: { id: t.id }, data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const me = await trainingEditor();
  if (me instanceof NextResponse) return me;
  const t = await find(ctx);
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.hsTicket.delete({ where: { id: t.id } });
  return NextResponse.json({ ok: true });
}
