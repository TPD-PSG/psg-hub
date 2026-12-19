// Events stage 2.7: the library for proposals, shared with Tenders (case studies, CVs), and cleared marketing photos.
import { NextResponse } from "next/server";
import { eventsViewer } from "@/lib/events";
import { proposalLibrary } from "@/lib/eventProposals";

export async function GET() {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "The library is for the events team" }, { status: 403 });
  return NextResponse.json(await proposalLibrary());
}
