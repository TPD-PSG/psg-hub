// Replacing TeamTrack, TWS stage part c (7 Dec 2026): TWS workshop offers and jobs in the crew app
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { myWorkshopJobs } from "@/lib/twsOffers";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await crewAppUser();
  if ("error" in me) return me.error;
  return NextResponse.json({ jobs: await myWorkshopJobs(me.crew.id) });
}
