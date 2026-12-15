// Apps development (15 Dec 2026): one app. Look with the Apps tick; change (stage, details, pin) with
// "Can act in the apps". Every change writes a history line saying who made it.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { devAppHistory, getDevApp, updateDevApp } from "@/lib/devApps";
import { parseDevAppPatch } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  return NextResponse.json({ app, history: await devAppHistory(app.id), canManage: who.canManage }, { headers: { "cache-control": "no-store" } });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const key = (await ctx.params).key;
  if (!(await getDevApp(key))) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const parsed = parseDevAppPatch(await req.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const app = await updateDevApp(key, parsed.patch, { id: who.id, name: who.name });
  return app ? NextResponse.json({ app }) : NextResponse.json({ error: "No such app" }, { status: 404 });
}
