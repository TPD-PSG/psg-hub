// Apps development stage 3 (15 Dec 2026): an app's work board. Look with the Apps tick; add with "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { addWork, getDevApp, workFor } from "@/lib/devApps";
import { parseWorkItem } from "@/lib/devAppsCore";
import { workAffecting } from "@/lib/devIdeas";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  // stage 10: work on other apps ticked as affecting this one
  return NextResponse.json({ items: await workFor(app.id), affecting: await workAffecting(app.key), canManage: who.canManage }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const parsed = parseWorkItem(await req.json().catch(() => null), true);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const item = await addWork(app.id, parsed.patch, { id: who.id, name: who.name });
  return "error" in item ? NextResponse.json(item, { status: 400 }) : NextResponse.json({ item }, { status: 201 });
}
