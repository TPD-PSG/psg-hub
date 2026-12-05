// The no-login meeting poll link (Dec 2026): /p/<code>. Shows only that poll; voters type their name
// and their browser keeps a random key (sent as `voter`) so they can come back and change answers.
// No cookies, rate-limited per address. Voters give their email (Dec 2026): only the organiser sees
// it, and they get the calendar invite when the time is set; the page never shows anyone else's.
import { NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { loadPoll, publicPoll, saveVotes } from "@/lib/meetingPolls";
import { CODE_RE, VOTER_KEY_RE, cleanAnswers, cleanEmail, cleanName, votingState } from "@/lib/meetingPollsCore";

export const dynamic = "force-dynamic";
const GONE = "This link isn't right, or the poll has been deleted";
const ipOf = (req: Request) => req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown";

async function find(code: string) {
  return CODE_RE.test(code) ? loadPoll({ code }) : null;
}

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!allowUse(`poll-view:${ipOf(req)}`, 300, 60 * 60_000)) return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  const p = await find((await params).code);
  if (!p || !p.linkOn) return NextResponse.json({ error: p ? "The organiser has turned this link off." : GONE }, { status: 404 });
  const voter = new URL(req.url).searchParams.get("voter");
  return NextResponse.json(publicPoll(p, voter && VOTER_KEY_RE.test(voter) ? voter : null));
}

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // A shared office connection may hold many voters, so the cap is per poll as well as overall
  if (!allowUse(`poll-vote:${ipOf(req)}`, 200, 60 * 60_000)) return NextResponse.json({ error: "Too many answers from here. Try again later." }, { status: 429 });
  const p = await find(code);
  if (!p) return NextResponse.json({ error: GONE }, { status: 404 });
  if (!allowUse(`poll-vote:${ipOf(req)}:${p.id}`, 40, 60 * 60_000)) return NextResponse.json({ error: "Too many answers from here. Try again later." }, { status: 429 });
  const state = votingState(p, new Date(), true);
  if (!state.open) return NextResponse.json({ error: state.why }, { status: 409 });
  const b = (await req.json().catch(() => null)) ?? {};
  if (typeof b.voter !== "string" || !VOTER_KEY_RE.test(b.voter)) return NextResponse.json({ error: "Reload the page and try again" }, { status: 400 });
  const name = cleanName(b.name);
  if (!name) return NextResponse.json({ error: "Type your name so the organiser knows who you are" }, { status: 400 });
  const email = cleanEmail(b.email);
  if (!email) return NextResponse.json({ error: "Type your email address, so the organiser can send you the meeting details" }, { status: 400 });
  const answers = cleanAnswers(b.answers, p.slots.map(s => s.id), p.ifNeedBe);
  if (!answers.size) return NextResponse.json({ error: "Answer at least one time" }, { status: 400 });
  await saveVotes(p.id, `k:${b.voter}`, name, null, answers, email);
  return NextResponse.json(publicPoll((await loadPoll({ id: p.id }))!, b.voter));
}
