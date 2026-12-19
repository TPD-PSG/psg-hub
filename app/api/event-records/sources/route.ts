// Events stage 1.4 (19 Dec 2026): won Events quotes and won tenders not yet made into an event, for
// "New from a won quote" on All events. The events team only (not crew or Finance).
import { NextResponse } from "next/server";
import { eventsViewer } from "@/lib/events";
import { eventSources } from "@/lib/eventSources";

export async function GET() {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew" || v.eventsRole === "finance") return NextResponse.json({ error: "Only the events team can set up events" }, { status: 403 });
  return NextResponse.json(await eventSources());
}
