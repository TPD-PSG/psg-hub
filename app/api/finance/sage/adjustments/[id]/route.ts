// A "fix by hand in Sage" item ticked off (13 Dec 2026): Finance staff who aren't view only. PUT { done }
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { logInvoice } from "@/lib/invoiceHistory";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const a = Number.isInteger(id) && id > 0 ? await prisma.sageAdjustment.findUnique({ where: { id }, select: { id: true, kind: true, invoiceId: true, doneAt: true } }) : null;
  if (!a || a.kind !== "manual") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const done = (await req.json().catch(() => ({})) as { done?: unknown }).done !== false;
  await prisma.sageAdjustment.update({ where: { id }, data: done ? { doneAt: new Date(), doneById: who.userId } : { doneAt: null, doneById: null } });
  await logInvoice(a.invoiceId, "sage", who.userId, { detail: done ? "Put right in Sage by hand" : "Not put right in Sage after all: back on the list" });
  return NextResponse.json({ ok: true });
}
