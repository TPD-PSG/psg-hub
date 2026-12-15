// Apps development stage 2 (15 Dec 2026): an app's roadmap. Look with the Apps tick; add with "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { addRoadmapItem, getDevApp, roadmapFor, whiteboardImport } from "@/lib/devApps";
import { parseRoadmapItem } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const wb = app.roadmapMovedAt ? null : await whiteboardImport(app.key);
  return NextResponse.json({ items: await roadmapFor(app.id), whiteboardReady: wb ? wb.items.length : 0, canManage: who.canManage }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const parsed = parseRoadmapItem(await req.json().catch(() => null), true);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  return NextResponse.json({ item: await addRoadmapItem(app.id, parsed.patch, { id: who.id, name: who.name }) }, { status: 201 });
}
