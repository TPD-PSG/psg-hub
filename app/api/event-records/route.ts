// Events (stage 1.1, 19 Dec 2026): the All events list and figures, and New event.
import { NextRequest, NextResponse } from "next/server";
import { eventsViewer, createEvent } from "@/lib/events";
import { loadEventList } from "@/lib/eventList";
import { eventFromQuote, eventFromTender } from "@/lib/eventSources";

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
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  // Stage 1.4: from a won Events quote or a won tender (the form's choices win over what they bring)
  const { fromQuoteId, fromTenderId, ...form } = b;
  const made = fromQuoteId ? await eventFromQuote(v, Number(fromQuoteId), form)
    : fromTenderId ? await eventFromTender(v, Number(fromTenderId), form)
    : await createEvent(v, form);
  if ("error" in made) return NextResponse.json({ error: made.error }, { status: (made as { status?: number }).status ?? 400 });
  return NextResponse.json(made, { status: 201 });
}
