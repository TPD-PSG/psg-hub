// Assets (15 Dec 2026): add photos, receipts and other papers to an asset.
import { NextRequest, NextResponse } from "next/server";
import { addAssetFiles, assetViewer, findAsset, forViewer, inputError } from "@/lib/assetsServer";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { files?: unknown };
  try {
    await addAssetFiles(a.id, body.files, v);
    const after = await findAsset(String(a.id));
    return NextResponse.json({ asset: after && forViewer(after, v) }, { status: 201 });
  } catch (e) { return inputError(e); }
}
