// Apps space, wave 2 (13 Dec 2026): each app's health (up or down, database time, version, checks), asked with
// the read-only feed token and kept a minute. ?fresh=1 asks again. Anyone who can see Apps (checked fresh).
import { NextResponse } from "next/server";
import { appsHealth, requireApps } from "@/lib/appsFeed";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const fresh = new URL(req.url).searchParams.get("fresh") === "1";
  return NextResponse.json({ health: await appsHealth({ fresh }) }, { headers: { "cache-control": "no-store" } });
}
