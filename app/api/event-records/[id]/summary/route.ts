// Events (stage 1.1, 19 Dec 2026): the shell's quick look-up for an event's section menu: its name, colour and
// the sections this person sees (built, on for its type, allowed for their events role).
import { NextRequest, NextResponse } from "next/server";
import { requireEvent } from "@/lib/events";
import { visibleGroups } from "@/lib/eventsCore";
import { safeJson } from "@/lib/parse";
import { eventsRules } from "@/lib/eventSettings";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const got = await requireEvent(id);
  if ("error" in got) return got.error;
  const e = got.event;
  return NextResponse.json({ name: e.production.name, color: e.production.color, groups: visibleGroups(got.v.eventsRole, e.eventType, safeJson<Record<string, boolean>>(e.sections, {}), await eventsRules()) });
}
