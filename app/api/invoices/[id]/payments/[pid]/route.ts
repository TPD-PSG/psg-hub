// Takes a payment off an invoice (entered by mistake), 6 Dec 2026. DELETE
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { settle } from "@/lib/salesInvoices";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const { id, pid } = await params;
  const n = await prisma.invoicePayment.deleteMany({ where: { id: Number(pid), invoiceId: Number(id) } });
  if (!n.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ invoice: await settle(Number(id)) });
}
