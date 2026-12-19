// Events stage 2.6: enquiries and venue holds. GET for the events team (not crew); POST adds an enquiry the team
// took (it lands with a draft quote): events lead, PMs and directors.
import { NextRequest, NextResponse } from "next/server";
import { eventsViewer } from "@/lib/events";
import { cleanEnquiry } from "@/lib/eventsCore";
import { canEditEnquiries, createEnquiry, enquiriesJson } from "@/lib/eventEnquiries";

export async function GET() {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "Enquiries are for the events team" }, { status: 403 });
  return NextResponse.json({ ...(await enquiriesJson()), canEdit: canEditEnquiries(v.eventsRole) });
}

export async function POST(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditEnquiries(v.eventsRole)) return NextResponse.json({ error: "Only the events team can add enquiries" }, { status: 403 });
  const c = cleanEnquiry(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
  const row = await createEnquiry(c.e, { source: "team", userId: v.userId });
  return NextResponse.json({ ...(await enquiriesJson()), canEdit: true, made: row.id }, { status: 201 });
}
