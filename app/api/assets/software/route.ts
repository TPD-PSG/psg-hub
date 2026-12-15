// Assets stage 6 (15 Dec 2026): software and subscriptions. GET the list (costs for Finance and
// directors only); POST adds a tool (any staff).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { addSoftware, softwareList } from "@/lib/software";
import { softwareError } from "@/lib/softwareRoute";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  return NextResponse.json(await softwareList(v));
}

export async function POST(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  try { await addSoftware((await req.json().catch(() => ({}))) as Record<string, unknown>, v); } catch (e) { return softwareError(e); }
  return NextResponse.json(await softwareList(v), { status: 201 });
}
