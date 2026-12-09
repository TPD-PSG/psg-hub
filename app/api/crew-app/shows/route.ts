// Phone apps stage 4 (9 Dec 2026): the shows this crew login can see in the app (given by the PM, until a
// week after the get-out), with how many things wait for them on each.
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { myShows } from "@/lib/showCrew";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ shows: await myShows(u.crew.id) });
}
