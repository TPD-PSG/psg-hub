// Assets stage 7 (15 Dec 2026): a lost or stolen report's steps { locked, accessCut, breach + breachNote
// (directors), policeRef, insuranceRef, found, close }.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { updateLoss } from "@/lib/assetCare";
import { careError, carePanel } from "@/lib/assetCareRoute";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ lid: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).lid);
  let assetId: number | null = null;
  try { assetId = Number.isInteger(id) ? await updateLoss(id, (await req.json().catch(() => ({}))) as Record<string, unknown>, v) : null; }
  catch (e) { return careError(e); }
  if (!assetId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await carePanel(assetId, v));
}
