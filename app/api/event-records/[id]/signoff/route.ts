// Events stage 2.4: what the sign-off pack PDF needs (the page builds the PDF).
import { NextRequest, NextResponse } from "next/server";
import { requireEvent } from "@/lib/events";
import { roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { signoffJson } from "@/lib/eventSignoff";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!roleSees(got.v.eventsRole, "safety", await eventsRules())) return NextResponse.json({ error: "Safety and licensing isn't part of your events role" }, { status: 403 });
  const x = await signoffJson(got.event.id, got.event.productionId);
  if (!x) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  return NextResponse.json(x);
}
