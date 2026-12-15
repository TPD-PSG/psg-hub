// Apps development stage 6 (15 Dec 2026): an app's costs, from Software & subscriptions. Everyone with the Apps tick
// sees them (Toby, 15 Dec); linking a subscription needs "Can act in the apps". POST { softwareId, sharePct? }.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { costsFor, getDevApp, linkCost, softwareChoices } from "@/lib/devApps";
import { parseShare } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const [costs, choices] = await Promise.all([costsFor(app.id), who.canManage ? softwareChoices() : Promise.resolve([])]);
  return NextResponse.json({ costs, choices }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const b = await req.json().catch(() => null) as { softwareId?: unknown; sharePct?: unknown } | null;
  const softwareId = Number(b?.softwareId);
  if (!Number.isInteger(softwareId) || softwareId <= 0) return NextResponse.json({ error: "Pick a subscription" }, { status: 400 });
  const share = parseShare(b?.sharePct);
  if ("error" in share) return NextResponse.json(share, { status: 400 });
  const r = await linkCost(app.id, softwareId, share.sharePct, { id: who.id, name: who.name });
  return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ costs: await costsFor(app.id) }, { status: 201 });
}
