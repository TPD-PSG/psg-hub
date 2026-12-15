// Assets stage 8 (15 Dec 2026): ask to move an item { toKit: { assetId, productId, reason } } or
// { toAsset: { barcode, type, reason } }; a director approves it.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { askToAsset, askToKit, movesList } from "@/lib/assetMoves";
import { outError } from "@/lib/assetOutsRoute";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const b = (await req.json().catch(() => ({}))) as { toKit?: Record<string, unknown>; toAsset?: Record<string, unknown> };
  try {
    if (b.toKit) { if (!(await askToKit(Number(b.toKit.assetId), b.toKit, v))) return NextResponse.json({ error: "No such asset" }, { status: 404 }); }
    else if (b.toAsset) await askToAsset(b.toAsset, v);
    else return NextResponse.json({ error: "Which way?" }, { status: 400 });
  } catch (e) { return outError(e); }
  return NextResponse.json(await movesList(v), { status: 201 });
}
