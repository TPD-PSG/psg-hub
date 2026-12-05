import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import type Anthropic from "@anthropic-ai/sdk";
import { runWithTools, ClaudeOutputError } from "@/lib/claude";
import { askViewer, runAskTool } from "@/lib/askData";
import { TOOL_DEFS, toolsFor, addSource, type AskSource } from "@/lib/askDataCore";
import { loadFile, loadBase64 } from "@/lib/storage";
import { allowUse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Ask Me Anything: answers from the policy documents, and (Dec 2026) from live budgets, schedules and
// bookings through read-only look-ups that run as the person asking. Each answer lists what it looked at.

export async function POST(req: NextRequest) {
  const session = await auth();
  const user = session?.user as { id?: string; role?: string } | undefined;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role === "client") return NextResponse.json({ error: "Not available" }, { status: 403 }); // (the proxy's "ask" module rule too)

  const { question, history } = await req.json().catch(() => ({}));
  if (typeof question !== "string" || !question.trim()) return NextResponse.json({ error: "No question" }, { status: 400 });
  if (question.length > 4000) return NextResponse.json({ error: "Please keep the question shorter" }, { status: 400 });
  // Each question sends the documents to Claude: a sensible allowance per person (audit round 2)
  if (!allowUse(`ask:${user.id}`, 30, 3600e3)) return NextResponse.json({ error: "That's a lot of questions this hour. Try again a bit later." }, { status: 429 });

  const viewer = await askViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const docs = await prisma.knowledgeDoc.findMany({ select: { name: true, mime: true, file: true, fileKey: true } });

  // Build document blocks for PDFs, plain text for others; stop at a total size Claude can take
  const MAX_TOTAL = 24 * 1024 * 1024; // base64 characters, under the request limit
  let total = 0;
  const docBlocks: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const doc of docs) {
    if (doc.mime === "application/pdf") {
      docBlocks.push({
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: await (async () => { const d = (await loadBase64(doc.fileKey, doc.file)) ?? ""; total += d.length; return d; })() },
        title: doc.name,
      });
    } else {
      // For non-PDF docs, include as text with a header
      const text = ((await loadFile(doc.fileKey, doc.file)) ?? Buffer.alloc(0)).toString("utf-8");
      total += text.length;
      docBlocks.push({ type: "text", text: `--- Document: ${doc.name} ---\n${text}` });
    }
  }

  if (total > MAX_TOTAL) return NextResponse.json({ error: "The document library has grown too big to send with each question. An admin needs to remove or split some documents." }, { status: 413 });

  // Mark the end of the documents for caching: follow-up questions reuse them at a fraction of the cost
  const last = docBlocks[docBlocks.length - 1];
  if (last && (last.type === "document" || last.type === "text")) last.cache_control = { type: "ephemeral" };

  // The documents (if any) always lead the conversation, so follow-up questions are answered from them too
  const turns = (Array.isArray(history) ? history : [])
    .filter((t: { role?: string; content?: unknown }) => (t.role === "user" || t.role === "assistant") && typeof t.content === "string" && t.content.trim())
    .slice(-20) as { role: "user" | "assistant"; content: string }[];
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...(docBlocks.length ? [
      { role: "user" as const, content: [...docBlocks, { type: "text" as const, text: "These are Production Solutions Group's policy documents. Answer my questions from them, and from the Hub's live data." }] },
      { role: "assistant" as const, content: "Understood. What would you like to know?" },
    ] : []),
    ...turns,
    { role: "user", content: question },
  ];
  // A conversation has to start with the person's own message
  while (messages.length && messages[0].role !== "user") messages.shift();

  const allowed = toolsFor(viewer);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const sources: AskSource[] = [];
  try {
    const answer = await runWithTools({
      feature: "ask",
      model: "claude-sonnet-5-5",
      maxTokens: 8000,
      system: `You are the PSG Hub's assistant for Production Solutions Group, a theatre production management company. Today is ${today} (UK).
Answer from the company policy documents provided, and from the Hub's live data through your look-ups (${allowed.join(", ") || "none"}). The look-ups are read-only: you can't change anything in the Hub, so if asked to, say where in the Hub to do it.
Never guess a figure, date or name: look it up, and if the look-ups don't have it, say so. Quote money as £ with commas. Keep answers short and practical: a sentence or two, or a short list or table for several shows.
${allowed.includes("budgets") ? "" : "This person can't see budgets. If they ask about money on a show, say budgets aren't available to them. "}${allowed.includes("who_is_booked") ? "" : "This person can't see who's booked. "}`,
      messages,
      tools: allowed.map(name => ({ name, ...TOOL_DEFS[name] })),
      maxTurns: 6,
      handle: async (name, input) => {
        const r = await runAskTool(viewer, name, input, today);
        for (const s of r.sources) addSource(sources, s);
        const text = JSON.stringify(r.data);
        return text.length > 60000 ? `${text.slice(0, 60000)} …(cut short: ask a narrower question)` : text;
      },
    });
    return NextResponse.json({ answer, sources: sources.slice(0, 8) });
  } catch (err) {
    const message = err instanceof ClaudeOutputError ? err.message : "Couldn't get an answer just now — please try again";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
