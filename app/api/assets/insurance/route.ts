// Assets stage 7 (15 Dec 2026): the insurance list, everything still held. Stage 9 adds the XLSX and PDF.
import { NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { insuranceList } from "@/lib/assetCare";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  return NextResponse.json({ list: await insuranceList() });
}
