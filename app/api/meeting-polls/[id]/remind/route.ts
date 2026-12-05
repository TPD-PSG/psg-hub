// Meeting polls (stage 4): remind everyone invited who hasn't voted (organiser or admin), at most
// once every 6 hours. Hub people get a notification; anyone else with an email gets the link.
import { NextResponse } from "next/server";
import { askViewer } from "@/lib/askData";
import { canRunPoll, loadPoll, pollResults, remindNonVoters } from "@/lib/meetingPolls";
import { canRemindNow, votingState } from "@/lib/meetingPollsCore";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await askViewer();
  if (!v) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await loadPoll({ id }) : null;
  if (!p) return NextResponse.json({ error: "Poll not found" }, { status: 404 });
  if (!canRunPoll(p, v)) return NextResponse.json({ error: "Only the organiser can send reminders" }, { status: 403 });
  const state = votingState(p);
  if (!state.open) return NextResponse.json({ error: state.why }, { status: 409 });
  if (!canRemindNow(p.remindedAt)) return NextResponse.json({ error: "A reminder went out in the last 6 hours. Try again later." }, { status: 429 });
  const reminded = await remindNonVoters(p);
  if (reminded.already) return NextResponse.json({ error: "A reminder has just gone out." }, { status: 409 });
  return NextResponse.json({ ...pollResults((await loadPoll({ id }))!, v), reminded });
}
