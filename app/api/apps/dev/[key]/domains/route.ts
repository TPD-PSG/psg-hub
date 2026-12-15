// Apps development stage 6 (15 Dec 2026): an app's domains with registrar and renewal date. Look with the Apps tick;
// add or change one with "Can act in the apps" (POST { name, registrar, renewsOn, autoRenew, note }).
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { domainsFor, getDevApp, saveDomain } from "@/lib/devApps";
import { parseDomain } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  return NextResponse.json({ domains: await domainsFor(app.id, app.domains) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const parsed = parseDomain(await req.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  const r = await saveDomain(app.id, parsed.patch, { id: who.id, name: who.name });
  return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ domain: r }, { status: 201 });
}
