// Replacing TeamTrack, TWS stage part d (7 Dec 2026): their TWS pay in the crew app (Earnings › TWS)
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { myTwsPay } from "@/lib/twsPay";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await crewAppUser();
  if ("error" in me) return me.error;
  return NextResponse.json({ bookings: await myTwsPay(me.crew.id) });
}
