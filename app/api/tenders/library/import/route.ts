// Import from an old bid (brief): AI splits a past submission into library answers. It runs in the
// background (a whole bid takes a while); the page asks GET until it's done. Nothing is saved to
// the library here: the page shows the answers for a person to keep, edit or drop.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractJson, ClaudeOutputError } from "@/lib/claude";
import { fileToContent } from "@/lib/venueParser";
import { libraryViewer } from "@/lib/tenderLibrary";
import { importKey, jobResult, jobRunning, saveJobResult, startJob } from "@/lib/bid";
import { IMPORT_PROMPT, IMPORT_SCHEMA } from "@/lib/bidAi";
import { isTopic } from "@/lib/tenderLibraryCore";

export async function GET() {
  const v = await libraryViewer();
  if ("error" in v) return v.error;
  return NextResponse.json({ running: jobRunning(importKey(v.userId)), result: await jobResult(importKey(v.userId)) });
}

export async function POST(req: NextRequest) {
  const v = await libraryViewer();
  if ("error" in v) return v.error;
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose the old bid" }, { status: 400 });
  const okType = ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(file.type);
  if (!okType) return NextResponse.json({ error: "Upload the old bid as a PDF or Word document" }, { status: 400 });
  if (file.size > 30 * 1024 * 1024) return NextResponse.json({ error: "That file is too big (30 MB at most)" }, { status: 400 });
  const block = await fileToContent(await file.arrayBuffer(), file.name, file.type);
  if (!block) return NextResponse.json({ error: "Couldn't open that file" }, { status: 400 });
  const key = importKey(v.userId);
  const started = startJob(key, async () => {
    try {
      const r = await extractJson<{ answers: { title: string; topic: string; text: string }[] }>({
        feature: "bid-import", model: "claude-opus-5-5", effort: "low", maxTokens: 32000, schema: IMPORT_SCHEMA,
        content: [block, { type: "text", text: IMPORT_PROMPT }],
      });
      const answers = (r.answers ?? []).filter(a => a.title?.trim() && a.text?.trim()).slice(0, 60)
        .map(a => ({ title: a.title.trim().slice(0, 160), topic: isTopic(a.topic) ? a.topic : "other", text: a.text.trim() }));
      await saveJobResult(key, { at: new Date().toISOString(), ok: true, source: file.name, answers });
    } catch (err) {
      console.error("[bid-import]", err);
      await saveJobResult(key, { at: new Date().toISOString(), ok: false, source: file.name, error: err instanceof ClaudeOutputError ? err.message : "Couldn't read that bid. Try again." });
    }
  });
  if (!started) return NextResponse.json({ error: "An old bid is already being read. Wait for it to finish." }, { status: 409 });
  return NextResponse.json({ running: true }, { status: 202 });
}

/** Clear the list once it's been dealt with. */
export async function DELETE() {
  const v = await libraryViewer();
  if ("error" in v) return v.error;
  await prisma.setting.deleteMany({ where: { key: importKey(v.userId) } });
  return NextResponse.json({ ok: true });
}
