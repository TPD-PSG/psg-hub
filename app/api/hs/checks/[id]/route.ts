// Group H&S stage 5: one site check and its history; change it, or archive it (off the due list,
// its history kept).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readCheckInput } from "@/lib/hsChecksCore";
import { loadCheck } from "../load";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const r = await loadCheck((await ctx.params).id);
  if ("error" in r) return r.error;
  return NextResponse.json(r.d);
}

export async function PATCH(req: Request, ctx: Ctx) {
  const r = await loadCheck((await ctx.params).id);
  if ("error" in r) return r.error;
  if (!r.d.me.edit) return NextResponse.json({ error: `Only admins and the H&S leads change ${r.d.check.company.name}'s checks` }, { status: 403 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (typeof b.archived === "boolean" && Object.keys(b).length === 1) {
    await prisma.hsCheck.update({ where: { id: r.d.check.id }, data: { archived: b.archived } });
    return NextResponse.json({ ok: true });
  }
  const v = readCheckInput(b);
  if ("error" in v) return NextResponse.json(v, { status: 400 });
  const ownerId = Number(b.ownerId) || null;
  if (ownerId && !(await prisma.user.findFirst({ where: { id: ownerId, role: { in: ["admin", "member"] }, deactivatedAt: null } }))) return NextResponse.json({ error: "Pick a member of staff for who it's down to" }, { status: 400 });
  await prisma.hsCheck.update({ where: { id: r.d.check.id }, data: { ...v, items: JSON.stringify(v.items), ownerId } });
  return NextResponse.json({ ok: true });
}
