// Crew rates used to be changed here, one space at a time. Since 7 Dec 2026 there's one crew rate
// card for pay and client charge, changed on Rates and IR35 (/api/crew-pay-rates).
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { RATES_MOVED } from "@/lib/crewRateAccess";

async function moved() {
  if (!(await auth())?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ error: RATES_MOVED }, { status: 410 });
}
export const PATCH = moved;
export const DELETE = moved;
