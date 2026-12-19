// Events (stage 1.1, 19 Dec 2026): the All events list and figures, and New event.
import { NextRequest, NextResponse } from "next/server";
import { eventsViewer, createEvent } from "@/lib/events";
import { loadEventList } from "@/lib/eventList";

export async function GET(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  const y = Number(new URL(req.url).searchParams.get("year"));
  return NextResponse.json(await loadEventList(v, Number.isInteger(y) && y > 2000 && y < 2100 ? y : new Date().getUTCFullYear()));
}

export async function POST(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  // Crew and Finance see events; the events team makes them
  if (v.eventsRole === "crew" || v.eventsRole === "finance") return NextResponse.json({ error: "Only the events team can set up events" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const made = await createEvent(v, body && typeof body === "object" ? body : {});
  if ("error" in made) return NextResponse.json({ error: made.error }, { status: 400 });
  return NextResponse.json(made, { status: 201 });
}
