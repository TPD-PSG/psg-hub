// Apps development stage 2 (15 Dec 2026): put one roadmap column in a new order ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp, reorderRoadmap } from "@/lib/devApps";
import { ROAD_KEYS, type RoadColumn } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const b = await req.json().catch(() => null) as { column?: unknown; ids?: unknown } | null;
  const ids = Array.isArray(b?.ids) ? b.ids.filter((n): n is number => Number.isInteger(n)).slice(0, 500) : null;
  if (!ROAD_KEYS.includes(b?.column as RoadColumn) || !ids) return NextResponse.json({ error: "Send a column and the items in order" }, { status: 400 });
  await reorderRoadmap(app.id, b!.column as RoadColumn, ids);
  return NextResponse.json({ ok: true });
}
