// Replacing TeamTrack, stage 1c: confirmed sign-ups waiting for a decision (anyone who can see the crew directory).
import { NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { waitingSignups } from "@/lib/crewSignup";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await crewUser();
  if ("error" in me) return me.error;
  return NextResponse.json({ signups: await waitingSignups(), canDecide: me.canEdit });
}
