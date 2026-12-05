// A crew member's own receipt, from their booking link (6 Dec 2026).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const o = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await prisma.crewOffer.findUnique({ where: { token }, select: { id: true } }) : null;
  const e = o && /^\d+$/.test(id) ? await prisma.crewExpense.findFirst({ where: { id: Number(id), offerId: o.id }, select: { receiptKey: true, receiptData: true, receiptMime: true, receiptName: true } }) : null;
  const buf = e?.receiptName ? await loadFile(e.receiptKey, e.receiptData) : null;
  if (!e || !buf) return NextResponse.json({ error: "No receipt" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(e.receiptMime, e.receiptName) });
}
