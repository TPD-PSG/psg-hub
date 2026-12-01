// The designer answers a finished piece by their private link (no login).
import { NextResponse } from "next/server";
import { designerByToken, portalBuild } from "@/lib/sampleServer";
import { answerApproval } from "@/lib/approvalServer";

export async function POST(req: Request, { params }: { params: Promise<{ token: string; partId: string }> }) {
  const p = await params;
  const d = await designerByToken(p.token);
  if (!d || !/^\d+$/.test(p.partId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await answerApproval(d.jobId, Number(p.partId), await req.json().catch(() => ({})), d.name);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ designer: d.name, ...(await portalBuild(d.jobId, p.token)) });
}
