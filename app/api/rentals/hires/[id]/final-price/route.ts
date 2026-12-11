// Rentals website stage 3 (11 Dec 2026): send a quote's final price by email, with the client's link to
// accept it ({ to? }: their email if not the hire's). Kept as a sent quote version.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound } from "@/lib/rentalAccess";
import { sendFinalPrice } from "@/lib/rentalWebQuotes";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseInt((await params).id);
  const h = Number.isInteger(id) ? await prisma.rentalHire.findUnique({ where: { id }, select: { id: true, entityId: true } }) : null;
  if (!h) return notFound();
  const a = await staffForEntity(h.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const r = await sendFinalPrice(h.id, a.user.userId, typeof b.to === "string" ? b.to : null);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
