// A bid's result (stage 6): anyone on the bid reads it; directors, BD and the bid lead record our
// score, the winner's, where our price ranked, the buyer's feedback and a mark for each answer.
// Marks feed each library answer's average score.
import { NextRequest, NextResponse } from "next/server";
import { bidFor } from "@/lib/bid";
import { resultData, saveResult } from "@/lib/tenderResults";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  return NextResponse.json(await resultData(b));
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  if (!b.canApprove) return NextResponse.json({ error: "Directors, BD or the bid lead record the result" }, { status: 403 });
  const r = await saveResult(b, await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(await resultData(b));
}
