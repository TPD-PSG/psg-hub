// One repeating invoice (13 Dec 2026): PUT changes it (or pauses it with { active: false }); DELETE
// removes it (the invoices it made stay).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { recurringFields } from "@/lib/recurringInput";

const idOf = async (p: Promise<{ id: string }>) => { const n = Number((await p).id); return Number.isInteger(n) && n > 0 ? n : 0; };

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = await idOf(params);
  if (!id || !(await prisma.recurringInvoice.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const f = await recurringFields(await req.json().catch(() => ({})), true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  return NextResponse.json(await prisma.recurringInvoice.update({ where: { id }, data: f.data as never }));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = await idOf(params);
  const n = id ? await prisma.recurringInvoice.deleteMany({ where: { id } }) : { count: 0 };
  if (!n.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
