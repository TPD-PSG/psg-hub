// AI reads one of the buyer's forms (PDF, Word or Excel) and lists its fields, saying which Hub fact
// fills each. The Hub then fills them itself; AI never supplies a value. It runs in the background
// (a long questionnaire takes a minute or two); the page asks GET until it's done. The new form is
// made straight away and every field shows its status, so a person checks it on the page.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractJson, ClaudeOutputError } from "@/lib/claude";
import { fileToContent } from "@/lib/venueParser";
import { bidFor, docBytes, jobResult, saveJobResult, startJob, jobRunning } from "@/lib/bid";
import { EXCEL, WORD, createForm, excelAsText, formReadKey } from "@/lib/bidForms";
import { formPrompt, formSchema } from "@/lib/bidAi";
import { SOURCES } from "@/lib/bidFormsCore";

const READABLE = ["application/pdf", "application/msword", WORD, EXCEL];

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  return NextResponse.json({ running: jobRunning(formReadKey(b.tender.id)), result: await jobResult(formReadKey(b.tender.id)) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const body = await req.json().catch(() => ({}));
  const id = Number(body.documentId);
  const doc = Number.isInteger(id) ? await prisma.buyerDocument.findFirst({ where: { id, tenderId: b.tender.id } }) : null;
  if (!doc) return NextResponse.json({ error: "Pick one of the buyer's documents" }, { status: 400 });
  if (!READABLE.includes(doc.mime)) return NextResponse.json({ error: "AI reads forms that are PDF, Word or Excel files" }, { status: 400 });
  if (doc.size > 20 * 1024 * 1024) return NextResponse.json({ error: "That form is too big to read (20 MB at most)" }, { status: 400 });

  const tenderId = b.tender.id, key = formReadKey(tenderId);
  const started = startJob(key, async () => {
    try {
      const buf = await docBytes(doc);
      if (!buf) throw new ClaudeOutputError("The form's file is missing.", "invalid_json");
      const isExcel = doc.mime === EXCEL;
      const block = isExcel
        ? { type: "text" as const, text: `The form "${doc.name}", cell by cell:\n\n${await excelAsText(buf)}` }
        : await fileToContent(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, doc.name, doc.mime);
      if (!block) throw new ClaudeOutputError("Couldn't open that file.", "invalid_json");
      const keys = SOURCES.map(s => s.key);
      const r = await extractJson<{ name: string; kind: string; fields: { part: string | null; label: string; hint: string | null; source: string; anchor: string | null }[] }>({
        feature: "bid-form-read", model: "claude-opus-5-5", effort: "low", maxTokens: 32000, schema: formSchema(keys),
        content: [block, { type: "text", text: formPrompt(SOURCES, isExcel) }],
      });
      const fields = (r.fields ?? []).filter(f => f.label?.trim()).map(f => ({ ...f, label: f.label.trim(), anchor: isExcel ? f.anchor : null }));
      if (!fields.length) throw new ClaudeOutputError("No fields to fill were found in that document.", "invalid_json");
      // Word and Excel forms are linked for the filled-in download
      const formId = await createForm(tenderId, r.name?.trim() || doc.name, r.kind, fields, doc.mime === WORD || isExcel ? doc.id : null);
      await saveJobResult(key, { at: new Date().toISOString(), ok: true, formId, fields: fields.length, source: doc.name });
    } catch (err) {
      console.error("[bid-form-read]", err);
      await saveJobResult(key, { at: new Date().toISOString(), ok: false, source: doc.name, error: err instanceof ClaudeOutputError ? err.message : "Couldn't read that form. Try again." });
    }
  });
  if (!started) return NextResponse.json({ error: "A form is already being read. Wait for it to finish." }, { status: 409 });
  return NextResponse.json({ running: true }, { status: 202 });
}

/** Clear the result once the page has shown it. */
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  await prisma.setting.deleteMany({ where: { key: formReadKey(b.tender.id) } });
  return NextResponse.json({ ok: true });
}
