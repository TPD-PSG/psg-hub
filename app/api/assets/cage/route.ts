// Assets stage 5 (15 Dec 2026): what's signed out of the TWS tool cage right now.
import { NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { cageOut, twsEntityId } from "@/lib/assetTws";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const tws = await twsEntityId();
  return NextResponse.json({ entityId: tws, out: tws ? await cageOut(tws) : [] });
}
