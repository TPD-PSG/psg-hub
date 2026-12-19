// Events stage 5.1: the Events dashboard's figures for a year. The events team, Finance and directors (not crew);
// each sees the events they can open.
import { NextRequest, NextResponse } from "next/server";
import { eventsViewer } from "@/lib/events";
import { loadDashboard } from "@/lib/eventDashboard";

export async function GET(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "The dashboard is for the events team, Finance and directors" }, { status: 403 });
  const y = Number(new URL(req.url).searchParams.get("year"));
  return NextResponse.json(await loadDashboard(v, Number.isInteger(y) && y > 2000 && y < 2100 ? y : new Date().getUTCFullYear()));
}
