// The Apps space (13 Dec 2026): every PSG app's overview at once (support, requests, billing), for admins and
// PSG staff with the Apps tick. ?fresh=1 skips the minute-old copy (the Refresh button).
import { NextResponse } from "next/server";
import { appsOverview, requireAppsViewer } from "@/lib/appsFeed";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const v = await requireAppsViewer();
  if ("error" in v) return v.error;
  const fresh = new URL(req.url).searchParams.get("fresh") === "1";
  return NextResponse.json(await appsOverview({ fresh }), { headers: { "cache-control": "no-store" } });
}
