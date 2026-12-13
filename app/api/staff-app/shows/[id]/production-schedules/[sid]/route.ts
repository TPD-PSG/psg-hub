// Phone app (13 Dec 2026): one production schedule, day by day with people on and hours. Sending uses
// the Hub's own /api/production-schedules/[id]/send, with the same checks.
import { NextRequest, NextResponse } from "next/server";
import { showViewer, showProductionSchedule } from "@/lib/staffShows";

export const dynamic = "force-dynamic";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string; sid: string }> }) {
  const v = await showViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  if (!v.productions) return NextResponse.json({ error: "Your login doesn't have the Productions area" }, { status: 403 });
  const { id, sid } = await params;
  const r = await showProductionSchedule(v, Number(id), Number(sid));
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status as number }) : NextResponse.json(r);
}
