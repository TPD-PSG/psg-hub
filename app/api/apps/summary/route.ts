// Apps space, wave 2 (13 Dec 2026): your summary email choice (daily on weekdays, weekly on Mondays; off unless
// chosen, except admins, who get the daily one). Anyone who can see Apps (checked fresh), for themselves only.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { prefsFor, setPrefs } from "@/lib/appsAlerts";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  return NextResponse.json({ prefs: await prefsFor(who), email: who.email }, { headers: { "cache-control": "no-store" } });
}

export async function PUT(req: Request) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Nothing was sent" }, { status: 400 });
  await setPrefs(who.id, { daily: b.daily === true, weekly: b.weekly === true });
  return NextResponse.json({ prefs: await prefsFor(who) });
}
