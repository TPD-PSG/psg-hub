// A crew expense's receipt, for Crewing and Finance (stage 2, 6 Dec 2026).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { requireExpenseChecker } from "@/lib/crewExpenseStaff";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await requireExpenseChecker();
  if ("error" in c) return c.error;
  const id = Number((await params).id);
  const e = Number.isInteger(id) ? await prisma.crewExpense.findUnique({ where: { id }, select: { receiptKey: true, receiptData: true, receiptMime: true, receiptName: true } }) : null;
  const buf = e?.receiptName ? await loadFile(e.receiptKey, e.receiptData) : null;
  if (!e || !buf) return NextResponse.json({ error: "No receipt" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(e.receiptMime, e.receiptName) });
}
