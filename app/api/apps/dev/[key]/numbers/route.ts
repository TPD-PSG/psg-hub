// Apps development stage 7 (15 Dec 2026): an app's numbers. GET (Apps tick): its Numbers tab (typed numbers, live
// feed customers, weeks spent, build weeks charged on). PUT { month, signups, activeUsers, paying, cancellations,
// revenue, note } ("Can act in the apps"): saves that month's numbers; all empty clears them.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp, numbersFor, saveNumbers } from "@/lib/devApps";
import { parseNumbers } from "@/lib/devAppsCore";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  return NextResponse.json(await numbersFor(app), { headers: { "cache-control": "no-store" } });
}

export async function PUT(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const parsed = parseNumbers(await req.json().catch(() => null), londonToday().slice(0, 7));
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  await saveNumbers(app.id, parsed.patch, { id: who.id, name: who.name });
  // the feed isn't asked again: the page keeps what it already shows
  return NextResponse.json(await numbersFor(app, { live: false }));
}
