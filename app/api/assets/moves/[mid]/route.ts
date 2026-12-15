// Assets stage 8 (15 Dec 2026): a move. POST { decide: { approve, note } } (directors) or
// { financeDone: true } (Finance, once Sage is updated).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { decideMove, financeDone, movesList } from "@/lib/assetMoves";
import { outError } from "@/lib/assetOutsRoute";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ mid: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).mid);
  const b = (await req.json().catch(() => ({}))) as { decide?: Record<string, unknown>; financeDone?: unknown };
  try {
    const t = !Number.isInteger(id) ? null : b.decide ? await decideMove(id, b.decide, v) : b.financeDone === true ? await financeDone(id, v) : undefined;
    if (t === undefined) return NextResponse.json({ error: "Say what to do" }, { status: 400 });
    if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (e) { return outError(e); }
  return NextResponse.json(await movesList(v));
}
