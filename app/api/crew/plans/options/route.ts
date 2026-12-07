// Replacing TeamTrack, stage 2a: what a booking's details can pick from, and where it can start from.
import { NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { planOptions } from "@/lib/crewPlans";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewUser();
  if ("error" in u) return u.error;
  return NextResponse.json(await planOptions());
}
