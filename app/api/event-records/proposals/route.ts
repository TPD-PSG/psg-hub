// Events stage 2.7: proposals. GET the list for the events team (not crew); POST { enquiryId } starts one from an
// enquiry with the starting sections: events lead, PMs and directors.
import { NextRequest, NextResponse } from "next/server";
import { eventsViewer } from "@/lib/events";
import { canEditProposals, createProposal, proposalsList } from "@/lib/eventProposals";

export async function GET() {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "Proposals are for the events team" }, { status: 403 });
  return NextResponse.json({ proposals: await proposalsList(), canEdit: canEditProposals(v.eventsRole) });
}

export async function POST(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditProposals(v.eventsRole)) return NextResponse.json({ error: "Only the events team makes proposals" }, { status: 403 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const r = await createProposal(Number(b.enquiryId) || 0, v.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ id: r.row.id }, { status: 201 });
}
