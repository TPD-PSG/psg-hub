// Cash flow: change or remove (archive) a regular item.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { itemData } from "@/lib/cashFlowItems";

type Ctx = { params: Promise<{ id: string }> };
async function find(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) ? prisma.cashFlowItem.findUnique({ where: { id } }) : null;
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const it = await find(ctx);
  if (!it || it.archived) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const d = await itemData(await req.json().catch(() => ({})), false);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  const item = await prisma.cashFlowItem.update({ where: { id: it.id }, data: d.data });
  return NextResponse.json({ item });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const it = await find(ctx);
  if (!it || it.archived) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.cashFlowItem.update({ where: { id: it.id }, data: { archived: true } });
  return NextResponse.json({ ok: true });
}
