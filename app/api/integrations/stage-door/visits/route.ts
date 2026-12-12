// Stage Door: today's planned visits to the workshop (designers, clients…), from JobVisit on its builds.
// lib/stageDoorFeed.ts, docs/STAGE_DOOR_FEED.md. Bearer STAGE_DOOR_SYNC_TOKEN; read-only.
import { NextRequest, NextResponse } from "next/server";
import { makeGuard } from "@/lib/night-run-sync";
import { stageDoorVisits } from "@/lib/stageDoorFeed";

const guard = makeGuard("STAGE_DOOR_SYNC_TOKEN");

export async function GET(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  return NextResponse.json({ serverTime: new Date().toISOString(), visits: await stageDoorVisits() }, { headers: { "Cache-Control": "no-store" } });
}
