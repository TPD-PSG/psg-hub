// Phone apps stage 3 (9 Dec 2026): "Your stay". The signed-in crew login's own hotel stays that haven't
// ended, from their bookings' Accommodation sections. No rates or costs. Crew logins only.
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { myUpcomingStays } from "@/lib/crewStays";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ stays: await myUpcomingStays(u.crew.id) });
}
