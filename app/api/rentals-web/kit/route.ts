// Rentals website (stage 1, 11 Dec 2026): the public kit feed the PSG website reads. Only kit ticked
// "Show on the website"; guide prices (the office sets the final price). Public: no sign-in.
import { NextResponse } from "next/server";
import { rentalsFeed } from "@/lib/rentalsWeb";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const feed = await rentalsFeed(url.searchParams.get("space"), url.origin);
  return NextResponse.json({ ...feed, updatedAt: new Date().toISOString() }, { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" } });
}
