// One quote version: the hire as it stood (for its PDF, or to go back to it).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound } from "@/lib/rentalAccess";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const p = await params;
  const h = await prisma.rentalHire.findUnique({ where: { id: parseInt(p.id) }, select: { id: true, entityId: true } });
  if (!h) return notFound();
  const a = await staffForEntity(h.entityId);
  if ("error" in a) return a.error;
  const v = await prisma.rentalQuoteVersion.findUnique({ where: { hireId_number: { hireId: h.id, number: parseInt(p.n) || 0 } } });
  if (!v) return notFound();
  return NextResponse.json({ number: v.number, sentAt: v.sentAt, note: v.note, createdAt: v.createdAt, hire: JSON.parse(v.snapshot) });
}
