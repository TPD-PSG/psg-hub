// Draft with AI (brief): from the question, what the documents say it must cover, the library
// answers and case studies the writer picked, and the company profile, within the word limit. It's
// saved as a version marked "AI draft" and the answer shows Drafted: a person still edits and
// sends it for review.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateText, ClaudeOutputError } from "@/lib/claude";
import { bidData, bidFor, profileFacts, questionFor, saveAnswer } from "@/lib/bid";
import { DRAFT_SYSTEM, draftPrompt } from "@/lib/bidAi";
import { caseStudyText } from "@/lib/bidCore";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; qid: string }> }) {
  const { id, qid } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await questionFor(b, qid);
  if ("error" in x) return x.error;
  const q = x.q;
  if (q.status === "ready") return NextResponse.json({ error: "This answer is approved. Edit it by hand, or ask for changes first." }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const nums = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter(Number.isInteger).slice(0, 8) : []);
  const libraryIds = nums(body.libraryIds), caseIds = nums(body.caseIds);
  const [library, cases, profile] = await Promise.all([
    prisma.libraryAnswer.findMany({ where: { id: { in: libraryIds }, archived: false }, select: { id: true, title: true, text: true } }),
    prisma.caseStudy.findMany({ where: { id: { in: caseIds }, archived: false } }),
    profileFacts(b.tender.id),
  ]);
  let text: string;
  try {
    text = await generateText({
      feature: "bid-draft", model: "claude-opus-5-5", effort: "low", maxTokens: 8000, system: DRAFT_SYSTEM,
      content: [{ type: "text", text: draftPrompt({ tender: b.tender, question: q, library, cases: cases.map(caseStudyText), profile, current: typeof body.current === "string" ? body.current.slice(0, 60000) : q.answer }) }],
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof ClaudeOutputError ? err.message : "Couldn't draft it. Try again." }, { status: 502 });
  }
  await saveAnswer(q, text.trim(), "ai", b.v.userId, { library: library.map(l => l.id), cases: cases.map(c => c.id) });
  return NextResponse.json(await bidData(b));
}
