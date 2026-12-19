// Events stage 4.2: the team's side of the client view (the event's Client view section).
import { NextResponse } from "next/server";
import { requireEvent } from "@/lib/events";
import { eventsRules } from "@/lib/eventSettings";
import { roleSees, type EventsRole } from "@/lib/eventsCore";

export const canEditClientView = (r: EventsRole | null) => r === "lead" || r === "pm" || r === "director";

export async function loadClientView(id: string, edit: boolean) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!roleSees(got.v.eventsRole, "clientview", await eventsRules())) return { error: NextResponse.json({ error: "The client view isn't part of your events role" }, { status: 403 }) };
  if (edit && !canEditClientView(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events lead, PM and directors can change what the client sees" }, { status: 403 }) };
  return got;
}
