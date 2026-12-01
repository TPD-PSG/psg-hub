// A signed-in designer answers a finished piece: approved, or requires attention with feedback.
import { NextResponse } from "next/server";
import { designerByLogin, portalBuild } from "@/lib/sampleServer";
import { answerApproval } from "@/lib/approvalServer";

export async function POST(req: Request, { params }: { params: Promise<{ jobId: string; partId: string }> }) {
  const p = await params;
  const d = /^\d+$/.test(p.jobId) && /^\d+$/.test(p.partId) ? await designerByLogin(Number(p.jobId)) : null;
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await answerApproval(d.jobId, Number(p.partId), await req.json().catch(() => ({})), d.name);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ designer: d.name, ...(await portalBuild(d.jobId)) });
}
