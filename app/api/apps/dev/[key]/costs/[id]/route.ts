// Apps development stage 6 (15 Dec 2026): change a subscription's share of an app's costs ({ sharePct: null = split
// equally }) or take it off the app ("Can act in the apps"). The subscription itself stays in the register.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { costsFor, getDevApp, setCostShare, unlinkCost } from "@/lib/devApps";
import { parseShare } from "@/lib/devAppsCore";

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
  const b = await req.json().catch(() => null) as { sharePct?: unknown } | null;
  const share = parseShare(b?.sharePct);
  if ("error" in share) return NextResponse.json(share, { status: 400 });
  if (!(await setCostShare(t.app.id, t.id, share.sharePct, { id: who.id, name: who.name }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ costs: await costsFor(t.app.id) });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const t = await target(ctx);
  if (!t || !(await unlinkCost(t.app.id, t.id, { id: who.id, name: who.name }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ costs: await costsFor(t.app.id) });
}
