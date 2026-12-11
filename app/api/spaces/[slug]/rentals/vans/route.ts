// Vans already going your way, for the rentals team (stage 6). GET: the vans Night Run sent, and the
// delivery discount. PUT { pct }: the discount (1 to 100%).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { upcomingVans, vanPct } from "@/lib/rentalVans";
import { readVanPct } from "@/lib/rentalVansCore";
import { pingRentalsSites } from "@/lib/rentalsWeb";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const [pct, vans, last] = await Promise.all([vanPct(s.space.id), upcomingVans(), prisma.rentalVanTrip.findFirst({ orderBy: { updatedAt: "desc" }, select: { updatedAt: true } })]);
  return NextResponse.json({ pct, vans, lastFromNightRun: last?.updatedAt ?? null });
}

export async function PUT(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const pct = readVanPct((await req.json().catch(() => ({}))).pct);
  if (pct == null) return bad("The discount is 1 to 100%");
  await prisma.rentalOfferSettings.upsert({ where: { entityId: s.space.id }, create: { entityId: s.space.id, vanPct: pct }, update: { vanPct: pct } });
  pingRentalsSites();
  return NextResponse.json({ pct });
}
