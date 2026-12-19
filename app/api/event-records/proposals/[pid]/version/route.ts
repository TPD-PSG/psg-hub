// Events stage 2.8: a new version of a sent proposal, to change it (the old link then says it's been replaced).
import { NextRequest, NextResponse } from "next/server";
import { eventsViewer } from "@/lib/events";
import { canEditProposals } from "@/lib/eventProposals";
import { newVersion } from "@/lib/eventProposalFlow";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ pid: string }> }) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditProposals(v.eventsRole)) return NextResponse.json({ error: "Only the events team changes proposals" }, { status: 403 });
  const r = await newVersion(Number((await params).pid) || 0, v.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ id: r.row.id }, { status: 201 });
}
