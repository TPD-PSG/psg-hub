// Voids an invoice or credit note (6 Dec 2026): kept for the record, marked void with who, when and
// why. Finance staff (not view only). POST { reason }
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { mayChangeInvoice, voidBlocker, voidInvoice } from "@/lib/invoiceVoid";
import { closedBlock } from "@/lib/financeLock";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const inv = Number.isInteger(id) && id > 0 ? await prisma.companyInvoice.findUnique({ where: { id }, select: { type: true, number: true, status: true, sentAt: true, issueDate: true, createdAt: true } }) : null;
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ok = await mayChangeInvoice();
  if ("error" in ok) return ok.error;
  const body = await req.json().catch(() => ({})) as { reason?: unknown };
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 3) return NextResponse.json({ error: "Say why it's being voided" }, { status: 400 });
  const lock = await closedBlock([inv.issueDate ?? inv.createdAt], ok.admin); // closed books: admins only (13 Dec 2026)
  if (lock.error) return lock.error;
  const blocked = await voidBlocker(id);
  if (blocked) return NextResponse.json({ error: blocked.error }, { status: blocked.status });
  const { warning } = await voidInvoice(id, ok.userId, reason);
  return NextResponse.json({ ok: true, warning });
}
