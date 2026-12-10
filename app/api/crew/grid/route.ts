// Replacing TeamTrack, stage 2c: the crew grid. GET ?from=YYYY-MM-DD&weeks=N (1 to 8): people × days
// with their crew bookings by status, other work, leave and can't-work days. Crew area or Productions.
import { NextRequest, NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { crewGrid } from "@/lib/crewGrid";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const sp = req.nextUrl.searchParams;
  const raw = sp.get("from") ?? "";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(raw) && !isNaN(Date.parse(raw)) ? raw : londonToday();
  const weeks = Math.max(1, Math.min(8, Number(sp.get("weeks")) || 2));
  return NextResponse.json({ ...(await crewGrid(from, weeks)), canEdit: u.canEdit });
}
