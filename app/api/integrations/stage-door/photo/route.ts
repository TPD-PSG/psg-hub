// A photo for Stage Door's tablet (docs/STAGE_DOOR_FEED.md), only for someone the people feed lists right now.
import { NextRequest, NextResponse } from "next/server";
import { makeGuard } from "@/lib/night-run-sync";
import { stageDoorPhoto } from "@/lib/stageDoorFeed";

const guard = makeGuard("STAGE_DOOR_SYNC_TOKEN");

export async function GET(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  const ref = req.nextUrl.searchParams.get("ref") ?? "";
  if (!/^(user|staff|crew|jobvisit):\d+$/.test(ref)) return NextResponse.json({ error: "ref must be user:, staff:, crew: or jobvisit:<id>" }, { status: 400 });
  const photo = await stageDoorPhoto(ref);
  if (!photo) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(photo.bytes), {
    headers: { "Content-Type": photo.mime, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
