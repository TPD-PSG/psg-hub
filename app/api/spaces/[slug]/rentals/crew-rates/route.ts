// A Rentals space's crew rates: read from the one crew rate card (pay and client charge), which is
// changed on Rates and IR35 (7 Dec 2026). Adding rates here has stopped.
import { NextResponse } from "next/server";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { crewRatesFor, RATES_MOVED } from "@/lib/crewRateAccess";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  return NextResponse.json({ rates: await crewRatesFor(s.space.id) });
}

export async function POST(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  return bad(RATES_MOVED, 410);
}
