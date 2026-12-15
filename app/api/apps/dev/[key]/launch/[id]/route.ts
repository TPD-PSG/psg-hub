// Apps development stage 6 (15 Dec 2026): tick, change or remove a launch checklist item ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { deleteLaunchItem, getDevApp, updateLaunchItem } from "@/lib/devApps";
import { parseLaunchItem } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string; id: string }> };
async function target(ctx: Ctx) {
  const { key, id } = await ctx.params;
  const n = Number(id);
  const app = Number.isInteger(n) && n > 0 ? await getDevApp(key) : null;
  return app ? { app, id: n } : null;
}

export async function PATCH(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const t = await target(ctx);
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const parsed = parseLaunchItem(await req.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  const r = await updateLaunchItem(t.app.id, t.id, parsed.patch, { id: who.id, name: who.name });
  return r ? NextResponse.json({ item: r }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const t = await target(ctx);
  if (!t || !(await deleteLaunchItem(t.app.id, t.id, { id: who.id, name: who.name }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
