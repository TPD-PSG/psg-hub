// Draft the executive summary with AI, from the tender, our answers so far and the company facts.
// It never invents facts: anything it needs and wasn't given is left as a [placeholder]. The draft
// goes back to the page to edit; nothing is saved until a person saves it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateText, ClaudeOutputError } from "@/lib/claude";
import { bidFor, profileFacts } from "@/lib/bid";
import { compareNumbers } from "@/lib/bidCore";
import { SUMMARY_SYSTEM, summaryPrompt } from "@/lib/bidAi";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const body = await req.json().catch(() => ({}));
  const [questions, profile] = await Promise.all([
    prisma.bidQuestion.findMany({ where: { tenderId: b.tender.id, answer: { not: "" } }, select: { number: true, wording: true, answer: true, sortOrder: true } }),
    profileFacts(b.tender.id),
  ]);
  questions.sort((x, y) => x.sortOrder - y.sortOrder || compareNumbers(x.number, y.number));
  if (!questions.length && !b.tender.summary) return NextResponse.json({ error: "Answer some questions first, or add what the buyer wants to the tender, so there's something to summarise." }, { status: 400 });
  try {
    const text = await generateText({
      feature: "bid-summary", model: "claude-opus-5-5", effort: "low", maxTokens: 3000, system: SUMMARY_SYSTEM,
      content: [{ type: "text", text: summaryPrompt({ tender: b.tender, answers: questions.slice(0, 30), profile, current: typeof body.current === "string" ? body.current.slice(0, 20000) : "" }) }],
    });
    return NextResponse.json({ text: text.trim() });
  } catch (err) {
    return NextResponse.json({ error: err instanceof ClaudeOutputError ? err.message : "Couldn't draft it. Try again." }, { status: 502 });
  }
}
