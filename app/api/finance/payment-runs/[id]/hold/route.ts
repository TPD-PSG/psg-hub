// Hold (or let go) a run's automatic remittances (18 Dec 2026): a Wise payment failed or was cancelled, so the
// Hub mustn't mark the run paid or tell suppliers they've been paid. POST { hold: boolean }.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { loadRun } from "@/lib/paymentRuns";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const run = await prisma.paymentRun.findUnique({ where: { id }, select: { remitDoneAt: true } });
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (run.remitDoneAt && b.hold === true) return NextResponse.json({ error: "The remittances have already gone" }, { status: 409 });
  await prisma.paymentRun.update({ where: { id }, data: b.hold === true ? { remitHeldAt: new Date(), remitHeldById: who.userId } : { remitHeldAt: null, remitHeldById: null } });
  return NextResponse.json({ run: await loadRun(id) });
}
