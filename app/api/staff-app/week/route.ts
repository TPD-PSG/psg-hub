// Phone apps stage 5 (9 Dec 2026): my week in the app, Monday to Sunday: shows I'm on, crew places I'm
// booked in, my leave, my crew bookings as PM, tasks due and bank holidays. ?from=YYYY-MM-DD (any day
// in the week; this week by default).
import { NextRequest, NextResponse } from "next/server";
import { myWeek, staffViewer } from "@/lib/staffApp";
import { isIsoDay, mondayOf } from "@/lib/staffAppCore";
import { ukDay } from "@/lib/dateRules";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const v = await staffViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const from = req.nextUrl.searchParams.get("from");
  return NextResponse.json(await myWeek(v, mondayOf(isIsoDay(from) ? from : ukDay(new Date()))));
}
