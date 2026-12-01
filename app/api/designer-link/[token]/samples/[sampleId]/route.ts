// The designer answers a sample round by their private link (no login).
import { NextResponse } from "next/server";
import { designerByToken, portalBuild, answerSample } from "@/lib/sampleServer";

export async function POST(req: Request, { params }: { params: Promise<{ token: string; sampleId: string }> }) {
  const p = await params;
  const d = await designerByToken(p.token);
  if (!d || !/^\d+$/.test(p.sampleId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await answerSample(d.jobId, Number(p.sampleId), await req.json().catch(() => ({})), d.name);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ designer: d.name, ...(await portalBuild(d.jobId, p.token)) });
}
