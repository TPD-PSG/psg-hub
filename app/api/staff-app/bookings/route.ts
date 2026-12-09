// Phone apps stage 5 (9 Dec 2026): your crew bookings (you're the PM, or you made it and nobody's named),
// on now or coming, with places still to fill and answers from the last three days; and today's crew.
// The booking itself, picking, asking and sending use the Hub's /api/crew/plans routes.
import { NextResponse } from "next/server";
import { myBookings, staffViewer } from "@/lib/staffApp";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await staffViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return NextResponse.json({ ...(await myBookings(v)), canEdit: v.crew });
}
