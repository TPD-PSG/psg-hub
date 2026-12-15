// Assets stage 8 (15 Dec 2026): company kit out on shows. GET (?show=<id> for one show, back too);
// POST { action: "out", numbers, productionId | site, dueBack } or { action: "back", numbers, notes }.
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { bringBack, sendOut } from "@/lib/assetOuts";
import { outError, outPage } from "@/lib/assetOutsRoute";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const show = Number(req.nextUrl.searchParams.get("show"));
  return NextResponse.json(await outPage(v, Number.isInteger(show) && show > 0 ? show : undefined));
}

export async function POST(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (b.action === "out") return NextResponse.json(await sendOut(b, v));
    if (b.action === "back") return NextResponse.json(await bringBack(b, v));
  } catch (e) { return outError(e); }
  return NextResponse.json({ error: "Out or back?" }, { status: 400 });
}
