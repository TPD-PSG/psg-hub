// Apps development stage 5 (15 Dec 2026): an app's releases. Look with the Apps tick; add one with "Can act in the
// apps" ({ version, releasedOn, notes, fixes: [report ids], whatsNew: true for a PSG Hub release }).
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { addRelease, getDevApp, releasesFor } from "@/lib/devApps";
import { parseRelease } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  return NextResponse.json({ releases: await releasesFor(app.id) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const parsed = parseRelease(body, true);
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  const fixes = Array.isArray(body?.fixes) ? body.fixes.map(Number).filter(n => Number.isInteger(n) && n > 0) : [];
  const r = await addRelease(app.id, parsed.patch, { fixes, whatsNew: body?.whatsNew === true }, { id: who.id, name: who.name });
  return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ release: r }, { status: 201 });
}
