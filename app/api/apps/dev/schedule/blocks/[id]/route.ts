// Apps development stage 4 (15 Dec 2026): drag a block to another week or app ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp, moveBlock } from "@/lib/devApps";
import { mondayOf, parseBlock } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  const body = await req.json().catch(() => null) as { app?: unknown } | null;
  const parsed = parseBlock(body);
  const app = typeof body?.app === "string" ? await getDevApp(body.app) : null;
  if (!Number.isInteger(id) || !app) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ("error" in parsed || !parsed.patch.weekStart) return NextResponse.json({ error: "error" in parsed ? parsed.error : "Say which week" }, { status: 400 });
  const r = await moveBlock(id, { appId: app.id, weekStart: mondayOf(parsed.patch.weekStart) }, { id: who.id, name: who.name });
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return "error" in r ? NextResponse.json(r, { status: 409 }) : NextResponse.json({ ok: true });
}
