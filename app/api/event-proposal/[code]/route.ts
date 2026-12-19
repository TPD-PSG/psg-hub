// Events stage 2.8: a client's proposal link (public: the random code is the key). GET the proposal as the client
// sees it; POST a tracking beat { visitor, seconds, sections, options } from the page.
import { NextRequest, NextResponse } from "next/server";
import { publicProposal, recordBeat } from "@/lib/eventProposalFlow";
import { allowUse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const p = await publicProposal((await params).code);
  if (!p) return NextResponse.json({ error: "This link isn't working" }, { status: 404 });
  return NextResponse.json(p, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowUse(`event-proposal-beat:${ip}`, 30, 60_000)) return NextResponse.json({ ok: true });
  const r = await recordBeat(code, await req.json().catch(() => null));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
