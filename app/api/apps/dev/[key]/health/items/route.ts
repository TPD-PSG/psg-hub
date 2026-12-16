// Apps development stage 9 (16 Dec 2026): add an incident or a deploy to an app (?type=incident|deploy).
// Needs "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { addDeploy, addIncident, healthTab } from "@/lib/devHealth";
import { parseDeploy, parseIncident } from "@/lib/devHealthCore";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const type = new URL(req.url).searchParams.get("type");
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const by = { id: who.id, name: who.name };
  if (type === "incident") {
    const p = parseIncident(b, true);
    if ("error" in p) return NextResponse.json(p, { status: 400 });
    const incident = await addIncident(app.id, p.patch, by);
    return NextResponse.json({ incident, ...(await healthTab(app.id)) }, { status: 201 });
  }
  if (type === "deploy") {
    const p = parseDeploy(b, true, londonToday());
    if ("error" in p) return NextResponse.json(p, { status: 400 });
    const deploy = await addDeploy(app.id, p.patch, by);
    return NextResponse.json({ deploy, ...(await healthTab(app.id)) }, { status: 201 });
  }
  return NextResponse.json({ error: "Say what to add" }, { status: 400 });
}
