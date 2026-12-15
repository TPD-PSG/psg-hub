// Apps development stage 5 (15 Dec 2026): "To roadmap": make a roadmap item from a report ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { reportToRoadmap } from "@/lib/devApps";
import { ROAD_KEYS, type RoadColumn } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  const b = await req.json().catch(() => null) as { column?: unknown } | null;
  const column = (ROAD_KEYS.includes(b?.column as RoadColumn) && b?.column !== "done" ? b!.column : "later") as RoadColumn;
  const r = Number.isInteger(id) && id > 0 ? await reportToRoadmap(id, column, { id: who.id, name: who.name }) : null;
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ report: r });
}
