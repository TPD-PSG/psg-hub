// Apps development stage 8 (15 Dec 2026): an app's brand kit. PATCH sets its Marketing brand, taglines, whether it
// carries "A Production Solutions Group product" and whether it holds children's data; POST makes a Marketing brand
// for it. Both need "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { makeBrand, rulesFor, saveKit } from "@/lib/devRules";
import { parseKit } from "@/lib/devRulesCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const p = parseKit(await req.json().catch(() => null));
  if ("error" in p) return NextResponse.json(p, { status: 400 });
  const r = await saveKit(app.id, p.patch, { id: who.id, name: who.name });
  if ("error" in r) return NextResponse.json(r, { status: 400 });
  return NextResponse.json(await rulesFor(app.id));
}

export async function POST(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const r = await makeBrand(app, { id: who.id, name: who.name });
  if ("error" in r) return NextResponse.json(r, { status: 400 });
  return NextResponse.json(await rulesFor(app.id), { status: 201 });
}
