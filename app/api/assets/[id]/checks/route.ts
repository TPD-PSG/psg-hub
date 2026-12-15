// Assets stage 2 (15 Dec 2026): an asset's checks (GET), or add one (POST { kind, label, intervalMonths, firstDue }).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer, findAsset } from "@/lib/assetsServer";
import { addCheck, assetChecks, checkError } from "@/lib/assetChecks";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  return NextResponse.json({ checks: await assetChecks(a.id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const a = await findAsset((await params).id);
  if (!a) return NextResponse.json({ error: "No asset with that number" }, { status: 404 });
  try { await addCheck(a.id, (await req.json().catch(() => ({}))) as Record<string, unknown>, v); }
  catch (e) { return checkError(e); }
  return NextResponse.json({ checks: await assetChecks(a.id) }, { status: 201 });
}
