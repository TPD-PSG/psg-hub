// Assets stage 2 (15 Dec 2026): log a check's result { passed, doneAt, doneBy, notes, certificate: { name, dataUrl } }.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { assetChecks, checkError, recordCheck } from "@/lib/assetChecks";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  try {
    const assetId = Number.isInteger(id) ? await recordCheck(id, (await req.json().catch(() => ({}))) as Record<string, unknown>, v) : null;
    if (!assetId) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ checks: await assetChecks(assetId) }, { status: 201 });
  } catch (e) { return checkError(e); }
}
