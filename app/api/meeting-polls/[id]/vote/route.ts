// Vote on a meeting poll from inside the Hub (Dec 2026), as yourself: the organiser, a Hub person
// invited, or an admin. Your answers are tied to your account, so the link isn't needed.
import { NextResponse } from "next/server";
import { askViewer } from "@/lib/askData";
import { prisma } from "@/lib/prisma";
import { canOpenPoll, canSeePoll, loadPoll, pollResults, saveVotes } from "@/lib/meetingPolls";
import { cleanAnswers, votingState } from "@/lib/meetingPollsCore";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await askViewer();
  if (!v) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await loadPoll({ id }) : null;
  if (!p || !(await canOpenPoll(p, v))) return NextResponse.json({ error: "Poll not found" }, { status: 404 });
  if (!canSeePoll(p, v)) return NextResponse.json({ error: "Only people invited can vote here. Use the poll's link to vote." }, { status: 403 });
  const state = votingState(p);
  if (!state.open) return NextResponse.json({ error: state.why }, { status: 409 });
  const b = await req.json().catch(() => ({}));
  const answers = cleanAnswers(b.answers, p.slots.map(s => s.id), p.ifNeedBe);
  if (!answers.size) return NextResponse.json({ error: "Answer at least one time" }, { status: 400 });
  const me = await prisma.user.findUnique({ where: { id: v.userId }, select: { name: true } });
  await saveVotes(p.id, `u:${v.userId}`, me?.name ?? "Someone", v.userId, answers);
  return NextResponse.json(pollResults((await loadPoll({ id: p.id }))!, v));
}
