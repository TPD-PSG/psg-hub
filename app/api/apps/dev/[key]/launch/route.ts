// Apps development stage 6 (15 Dec 2026): an app's launch checklist. Look with the Apps tick; add with "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { addLaunchItem, getDevApp, launchFor } from "@/lib/devApps";
import { parseLaunchItem } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  return NextResponse.json({ items: await launchFor(app.id) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const parsed = parseLaunchItem(await req.json().catch(() => null), true);
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  return NextResponse.json({ item: await addLaunchItem(app.id, parsed.patch, { id: who.id, name: who.name }) }, { status: 201 });
}
