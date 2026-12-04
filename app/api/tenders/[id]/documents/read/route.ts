// AI reads the buyer's documents (brief: "Read the documents"): the questions with their wording,
// weightings, limits and what each must cover, plus closing dates and award criteria. It runs in the
// background (a long ITT takes a minute or two); the page asks GET until it's done. Nothing is
// added until a person checks the list (POST /questions with the ones they keep).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractJson, ClaudeOutputError } from "@/lib/claude";
import { fileToContent } from "@/lib/venueParser";
import { bidFor, docBytes, jobResult, readKey, readStatus, saveJobResult, startJob } from "@/lib/bid";
import { READ_SCHEMA, readPrompt } from "@/lib/bidAi";
import { cleanRead } from "@/lib/bidCore";

const READABLE = ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain"];

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  return NextResponse.json({ running: readStatus(b.tender.id), result: await jobResult(readKey(b.tender.id)) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const body = await req.json().catch(() => ({}));
  const wanted = Array.isArray(body.documentIds) ? body.documentIds.map(Number).filter(Number.isInteger) : [];
  const docs = await prisma.buyerDocument.findMany({ where: { tenderId: b.tender.id, ...(wanted.length ? { id: { in: wanted } } : {}) } });
  const readable = docs.filter(d => READABLE.includes(d.mime));
  if (!readable.length) return NextResponse.json({ error: "Upload the ITT or specification as a PDF or Word document first" }, { status: 400 });
  if (readable.reduce((s, d) => s + d.size, 0) > 30 * 1024 * 1024) return NextResponse.json({ error: "Those documents are too big to read together (30 MB at most): pick fewer" }, { status: 400 });

  const tender = b.tender;
  const started = startJob(readKey(tender.id), async () => {
    try {
      const content = [];
      for (const d of readable) {
        const buf = await docBytes(d);
        if (!buf) continue;
        if (d.mime === "text/plain") content.push({ type: "text" as const, text: `Document text (${d.name}):\n\n${buf.toString("utf8").slice(0, 400000)}` });
        else {
          const block = await fileToContent(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, d.name, d.mime);
          if (block) content.push(block);
        }
      }
      const raw = await extractJson<{ questions: unknown[]; closesAt: string | null; clarifyBy: string | null; awardCriteria: string | null; summary: string | null }>({
        feature: "bid-read", model: "claude-opus-5-5", effort: "low", maxTokens: 32000, schema: READ_SCHEMA,
        content: [...content, { type: "text", text: readPrompt(tender) }],
      });
      const okDate = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) ? s : null);
      await saveJobResult(readKey(tender.id), {
        at: new Date().toISOString(), ok: true, documentIds: readable.map(d => d.id), questions: cleanRead(raw.questions),
        details: { closesAt: okDate(raw.closesAt), clarifyBy: okDate(raw.clarifyBy), awardCriteria: raw.awardCriteria?.slice(0, 500) ?? null, summary: raw.summary?.slice(0, 2000) ?? null },
      });
      await prisma.buyerDocument.updateMany({ where: { id: { in: readable.map(d => d.id) } }, data: { readAt: new Date() } });
    } catch (err) {
      console.error("[bid-read]", err);
      await saveJobResult(readKey(tender.id), { at: new Date().toISOString(), ok: false, error: err instanceof ClaudeOutputError ? err.message : "Couldn't read the documents. Try again, or add the questions by hand." });
    }
  });
  return NextResponse.json({ running: true, started }, { status: 202 });
}

/** Clear the list once it's been dealt with. */
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  await prisma.setting.deleteMany({ where: { key: readKey(b.tender.id) } });
  return NextResponse.json({ ok: true });
}
