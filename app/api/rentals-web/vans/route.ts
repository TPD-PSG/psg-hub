// Rentals website stage 6 (11 Dec 2026): vans already going your way, for the website. Public: only the
// day, the town and the postcode area (never the client or the job), with the delivery discount.
import { NextResponse } from "next/server";
import { webSpace } from "@/lib/rentalsWeb";
import { upcomingVans, vanPct } from "@/lib/rentalVans";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const space = await webSpace(new URL(req.url).searchParams.get("space"));
  const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" };
  if (!space) return NextResponse.json({ pct: 30, vans: [] }, { headers });
  const [pct, vans] = await Promise.all([vanPct(space.id), upcomingVans()]);
  return NextResponse.json({ pct, vans: vans.map(v => ({ id: v.id, day: v.day, town: v.town, postcode: v.postcode })) }, { headers });
}
