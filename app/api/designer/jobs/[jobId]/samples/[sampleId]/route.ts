// A signed-in designer answers a sample round: { outcome: "approve" | "next" | "more", chosenImageId?, feedback? }.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { designerByLogin, portalBuild, answerSample } from "@/lib/sampleServer";

export async function POST(req: Request, { params }: { params: Promise<{ jobId: string; sampleId: string }> }) {
  const p = await params;
  const d = /^\d+$/.test(p.jobId) ? await designerByLogin(Number(p.jobId)) : null;
  if (!d || !/^\d+$/.test(p.sampleId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const me = (await auth())?.user as { name?: string } | undefined;
  const r = await answerSample(d.jobId, Number(p.sampleId), await req.json().catch(() => ({})), me?.name || d.name);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ designer: d.name, ...(await portalBuild(d.jobId)) });
}
