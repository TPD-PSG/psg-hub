// Crew app (stage 3a, 7 Dec 2026): the signed-in crew login's shifts. Crew logins only.
import { NextResponse } from "next/server";
import { crewAppUser, myShifts } from "@/lib/crewApp";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ name: u.crew.name, type: u.crew.workerType, ...(await myShifts(u.crew.id)) });
}
