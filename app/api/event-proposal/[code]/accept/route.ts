// Events stage 2.8: the client accepts a proposal: { option, agree, name, position, email, signature }.
import { NextRequest, NextResponse } from "next/server";
import { acceptProposal, publicProposal } from "@/lib/eventProposalFlow";
import { allowUse } from "@/lib/rate-limit";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
  if (!allowUse(`event-proposal-accept:${code.slice(0, 12)}:${ip || "local"}`, 20, 10 * 60_000)) return NextResponse.json({ error: "Too many tries: wait a few minutes" }, { status: 429 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const r = await acceptProposal(code, b, ip);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(await publicProposal(code));
}
