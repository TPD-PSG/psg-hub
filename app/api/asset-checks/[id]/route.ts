// Assets stage 2 (15 Dec 2026): change how often a check is due (PATCH { intervalMonths }) or take it off (PATCH { archived: true }).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { assetChecks, changeCheck, checkError } from "@/lib/assetChecks";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  try {
    const assetId = Number.isInteger(id) ? await changeCheck(id, (await req.json().catch(() => ({}))) as Record<string, unknown>, v) : null;
    if (!assetId) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ checks: await assetChecks(assetId) });
  } catch (e) { return checkError(e); }
}
