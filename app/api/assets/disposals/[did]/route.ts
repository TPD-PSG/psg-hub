// Assets stage 7 (15 Dec 2026): a disposal. POST { wipe: { name, dataUrl } } adds the data-wipe
// certificate (any staff); { decide: { approve, note } } is a director's; { sageClosed: true } is Finance's.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { addWipeCertificate, decideDisposal, sageClosed } from "@/lib/assetCare";
import { careError, carePanel } from "@/lib/assetCareRoute";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ did: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).did);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { wipe?: unknown; decide?: Record<string, unknown>; sageClosed?: unknown };
  let assetId: number | null = null;
  try {
    if (b.wipe) assetId = await addWipeCertificate(id, b.wipe, v);
    else if (b.decide) assetId = await decideDisposal(id, b.decide, v);
    else if (b.sageClosed === true) assetId = await sageClosed(id, v);
    else return NextResponse.json({ error: "Say what to do" }, { status: 400 });
  } catch (e) { return careError(e); }
  if (!assetId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await carePanel(assetId, v));
}
