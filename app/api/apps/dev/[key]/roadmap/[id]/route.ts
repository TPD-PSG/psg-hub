// Apps development stage 2 (15 Dec 2026): change, move or remove one roadmap item ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { deleteRoadmapItem, getDevApp, updateRoadmapItem } from "@/lib/devApps";
import { parseRoadmapItem } from "@/lib/devAppsCore";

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
  const parsed = parseRoadmapItem(await req.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const item = await updateRoadmapItem(t.app.id, t.id, parsed.patch, { id: who.id, name: who.name });
  return item ? NextResponse.json({ item }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const t = await target(ctx);
  if (!t || !(await deleteRoadmapItem(t.app.id, t.id, { id: who.id, name: who.name }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
