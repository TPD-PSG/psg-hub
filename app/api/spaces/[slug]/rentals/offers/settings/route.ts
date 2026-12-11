// The suggested discounts for the Thursday fill (a setting): { quietPct, veryQuietPct, autoFill }.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { readPct } from "@/lib/rentalOffersCore";

export async function PUT(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const quietPct = readPct(b.quietPct), veryQuietPct = readPct(b.veryQuietPct);
  if (quietPct == null || veryQuietPct == null) return bad("Each suggested % off must be between 1 and 90");
  const autoFill = b.autoFill !== false;
  const r = await prisma.rentalOfferSettings.upsert({ where: { entityId: s.space.id }, create: { entityId: s.space.id, quietPct, veryQuietPct, autoFill }, update: { quietPct, veryQuietPct, autoFill } });
  return NextResponse.json({ settings: { quietPct: r.quietPct, veryQuietPct: r.veryQuietPct, autoFill: r.autoFill } });
}
