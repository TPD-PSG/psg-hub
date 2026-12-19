// Events stage 1.4 (19 Dec 2026): Copy an event to new dates. Anyone in the events team who can see the
// event (not crew or Finance). Brings across details, budget lines, contacts, site plans and team rows;
// leaves behind bookings, POs, funds, guests and invoices.
import { NextResponse } from "next/server";
import { requireEvent } from "@/lib/events";
import { copyEvent } from "@/lib/eventSources";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const got = await requireEvent(id);
  if ("error" in got) return got.error;
  if (got.v.eventsRole === "crew" || got.v.eventsRole === "finance") return NextResponse.json({ error: "Only the events team can set up events" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const made = await copyEvent(got.v, got.event.id, body && typeof body === "object" ? body : {});
  if ("error" in made) return NextResponse.json({ error: made.error }, { status: made.status ?? 400 });
  return NextResponse.json(made, { status: 201 });
}
