// Apps development stage 5 (15 Dec 2026): an app's bugs, feedback and support messages. Look with the Apps tick;
// add one (or paste an email in: { pasted }) with "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { addPastedEmail, addReport, getDevApp, reportsFor } from "@/lib/devApps";
import { parsePastedEmail, parseReport } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  return NextResponse.json({ reports: await reportsFor(app.id) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const by = { id: who.id, name: who.name };
  if (body && "pasted" in body) {
    const e = parsePastedEmail(body.pasted);
    if ("error" in e) return NextResponse.json(e, { status: 400 });
    const r = await addPastedEmail(app.id, e, by);
    return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ report: r }, { status: 201 });
  }
  const parsed = parseReport(body, true);
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  const { appId: _a, ...patch } = parsed.patch;
  void _a;
  const r = await addReport(app.id, patch, by);
  return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ report: r }, { status: 201 });
}
