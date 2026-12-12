// Stage Door people feed (lib/stageDoorFeed.ts, docs/STAGE_DOOR_FEED.md): everyone who can sign in on Stage Door's
// reception tablet. Bearer STAGE_DOOR_SYNC_TOKEN; read-only.
import { NextRequest, NextResponse } from "next/server";
import { makeGuard } from "@/lib/night-run-sync";
import { stageDoorPeople } from "@/lib/stageDoorFeed";

const guard = makeGuard("STAGE_DOOR_SYNC_TOKEN");

export async function GET(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  const serverTime = new Date().toISOString();
  return NextResponse.json({ serverTime, people: await stageDoorPeople() }, { headers: { "Cache-Control": "no-store" } });
}
