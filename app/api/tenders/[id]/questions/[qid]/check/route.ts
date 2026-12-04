// Check against question (brief): what the question or the documents ask for that the answer
// doesn't cover yet. Saved on the question so everyone on the bid sees the same list.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractJson, ClaudeOutputError } from "@/lib/claude";
import { bidData, bidFor, questionFor } from "@/lib/bid";
import { CHECK_SCHEMA, checkPrompt } from "@/lib/bidAi";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string; qid: string }> }) {
  const { id, qid } = await params;
  const b = await bidFor(id);
  if ("error" in b) return b.error;
  const x = await questionFor(b, qid);
  if ("error" in x) return x.error;
  if (!x.q.answer.trim()) return NextResponse.json({ error: "Write an answer first" }, { status: 400 });
  let r: { gaps: string[]; placeholders: number };
  try {
    r = await extractJson({ feature: "bid-check", model: "claude-opus-5-5", effort: "low", maxTokens: 4000, schema: CHECK_SCHEMA, content: [{ type: "text", text: checkPrompt(x.q, x.q.answer) }] });
  } catch (err) {
    return NextResponse.json({ error: err instanceof ClaudeOutputError ? err.message : "Couldn't check it. Try again." }, { status: 502 });
  }
  const placeholders = (x.q.answer.match(/\[[^\]\n]{1,200}\]/g) ?? []).length; // counted here, not trusted to AI
  await prisma.bidQuestion.update({ where: { id: x.q.id }, data: { check: JSON.stringify({ at: new Date().toISOString(), gaps: (r.gaps ?? []).map(String).slice(0, 20), placeholders }) } });
  return NextResponse.json(await bidData(b));
}
