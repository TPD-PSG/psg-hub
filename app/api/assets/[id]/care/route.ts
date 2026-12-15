// Assets stage 7 (15 Dec 2026): an asset's repairs, disposal and lost or stolen reports. POST
// { repair } | { dispose } | { loss } starts one (any staff).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer, findAsset } from "@/lib/assetsServer";
import { addRepair, reportLoss, requestDisposal } from "@/lib/assetCare";
import { careError, carePanel } from "@/lib/assetCareRoute";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  return NextResponse.json(await carePanel(a.id, v));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as Record<string, Record<string, unknown> | undefined>;
  try {
    if (b.repair) await addRepair(a.id, b.repair, v);
    else if (b.dispose) await requestDisposal(a.id, b.dispose, v);
    else if (b.loss) await reportLoss(a.id, b.loss, v);
    else return NextResponse.json({ error: "Say what to report" }, { status: 400 });
  } catch (e) { return careError(e); }
  return NextResponse.json(await carePanel(a.id, v), { status: 201 });
}
