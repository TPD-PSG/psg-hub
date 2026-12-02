// Voice quote: POST { transcript, markup } → draft lines for this quote, not saved (the estimator
// checks them and adds them in the editor). Claude reads the walkthrough; costs come from the
// quote company's stock, labour types and the standard workshop day rate.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { denyOutOfScope } from "@/lib/companyScope";
import { requireStaff } from "@/lib/quoteData";
import { workshopDayRate } from "@/lib/buildQuote";
import { extractJson, ClaudeOutputError } from "@/lib/claude";
import { DRAFT_SCHEMA, draftPrompt, costDraft, TRANSCRIPT_MIN, TRANSCRIPT_MAX, type Draft } from "@/lib/voiceQuote";

export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const outOfScope = await denyOutOfScope("quote", id);
  if (outOfScope) return outOfScope;
  const who = await requireStaff();
  if ("error" in who) return who.error;
  const quote = /^\d+$/.test(id) ? await prisma.quote.findUnique({ where: { id: Number(id) }, select: { id: true, entityId: true } }) : null;
  if (!quote) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const transcript = typeof body?.transcript === "string" ? body.transcript.trim() : "";
  if (transcript.length < TRANSCRIPT_MIN) return NextResponse.json({ error: "Record or type a bit more of the walkthrough first" }, { status: 400 });
  if (transcript.length > TRANSCRIPT_MAX) return NextResponse.json({ error: "That's too long for one go: split it into a few drafts" }, { status: 400 });
  const markupPct = Number.isFinite(Number(body?.markup)) ? Math.min(Math.max(Number(body.markup), 0), 500) : 30;
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Voice drafts aren't set up on this server" }, { status: 503 });

  const where = quote.entityId ? { entityId: quote.entityId, archived: false } : { id: -1 };
  const [stock, labour, dayRate] = await Promise.all([
    prisma.stockItem.findMany({ where, select: { id: true, name: true, unit: true, unitCost: true }, orderBy: { name: "asc" }, take: 800 }),
    prisma.labourType.findMany({ where, select: { id: true, name: true, dayRate: true }, orderBy: { name: "asc" } }),
    workshopDayRate(),
  ]);
  try {
    const p = draftPrompt(transcript, stock, labour);
    const draft = await extractJson<Draft>({ model: "claude-sonnet-5-5", system: p.system, content: p.content, schema: DRAFT_SCHEMA, effort: "low", maxTokens: 12000, feature: "voice_quote" });
    return NextResponse.json(costDraft(draft, { stock, labour, dayRate, markupPct }));
  } catch (e) {
    const msg = e instanceof ClaudeOutputError ? e.message : "Couldn't draft the quote just now. Try again in a minute.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
