// Finance › Projections (12 Dec 2026): import a projections workbook (.xlsx). POST { file (data URL or
// base64), fileName, entityId?, choices?, parts?, apply? }. Without apply it says what it found and the
// Sage code it suggests for each line (no pay is sent back); with apply it saves a new version.
// choices: { [row]: Sage code | "skip" }, parts: { [row]: company part id }.
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { applyImport, planImport, previewOf } from "@/lib/projectionsData";

export const dynamic = "force-dynamic";

const MAX = 8 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { file?: unknown; fileName?: unknown; entityId?: unknown; choices?: unknown; parts?: unknown; apply?: unknown };
  if (typeof b.file !== "string" || !b.file) return NextResponse.json({ error: "Choose the projections workbook (.xlsx)" }, { status: 400 });
  const m = /^data:[^;,]*;base64,([\s\S]*)$/.exec(b.file);
  const buf = Buffer.from(m ? m[1] : b.file, "base64");
  if (!buf.length) return NextResponse.json({ error: "That file is empty" }, { status: 400 });
  if (buf.length > MAX) return NextResponse.json({ error: "That file is too big (8 MB at most)" }, { status: 400 });
  if (buf.subarray(0, 2).toString("latin1") !== "PK") return NextResponse.json({ error: "That isn't an .xlsx workbook. In Excel, save it as .xlsx and try again." }, { status: 400 });
  const fileName = typeof b.fileName === "string" && b.fileName.trim() ? b.fileName.trim() : "workbook.xlsx";
  const entityId = typeof b.entityId === "number" && Number.isInteger(b.entityId) ? b.entityId : null;
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
  const choices = Object.fromEntries(Object.entries(obj(b.choices)).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, v as string]));
  const parts = Object.fromEntries(Object.entries(obj(b.parts)).filter(([, v]) => typeof v === "number").map(([k, v]) => [k, v as number]));
  const plan = await planImport(buf, fileName, { entityId, choices, parts });
  if ("error" in plan) return NextResponse.json({ error: plan.error }, { status: 400 });
  if (b.apply !== true) return NextResponse.json(previewOf(plan));
  const done = await applyImport(plan, who.userId);
  if ("error" in done) return NextResponse.json({ error: done.error, ...previewOf(plan) }, { status: 400 });
  return NextResponse.json(done);
}
