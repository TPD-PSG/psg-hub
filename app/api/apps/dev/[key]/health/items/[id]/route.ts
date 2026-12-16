// Apps development stage 9 (16 Dec 2026): change or remove one incident or deploy (?type=incident|deploy).
// Needs "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { deleteDeploy, deleteIncident, healthTab, updateDeploy, updateIncident } from "@/lib/devHealth";
import { parseDeploy, parseIncident } from "@/lib/devHealthCore";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string; id: string }> };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

async function target(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return { error: who.error };
  const { key, id } = await ctx.params;
  const app = await getDevApp(key);
  const n = Number(id);
  if (!app || !Number.isInteger(n) || n < 1) return { error: notFound() };
  const type = new URL(req.url).searchParams.get("type");
  if (type !== "incident" && type !== "deploy") return { error: NextResponse.json({ error: "Say what to change" }, { status: 400 }) };
  return { app, id: n, type, by: { id: who.id, name: who.name } };
}

export async function PATCH(req: Request, ctx: Ctx) {
  const t = await target(req, ctx);
  if ("error" in t) return t.error;
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (t.type === "incident") {
    const p = parseIncident(b, false);
    if ("error" in p) return NextResponse.json(p, { status: 400 });
    const r = await updateIncident(t.id, t.app.id, p.patch, t.by);
    if (!r) return notFound();
    if ("error" in r) return NextResponse.json(r, { status: 400 });
    return NextResponse.json({ incident: r, ...(await healthTab(t.app.id)) });
  }
  const p = parseDeploy(b, false, londonToday());
  if ("error" in p) return NextResponse.json(p, { status: 400 });
  const r = await updateDeploy(t.id, t.app.id, p.patch, t.by);
  return r ? NextResponse.json({ deploy: r, ...(await healthTab(t.app.id)) }) : notFound();
}

export async function DELETE(req: Request, ctx: Ctx) {
  const t = await target(req, ctx);
  if ("error" in t) return t.error;
  const ok = t.type === "incident" ? await deleteIncident(t.id, t.app.id, t.by) : await deleteDeploy(t.id, t.app.id, t.by);
  return ok ? NextResponse.json({ ok: true, ...(await healthTab(t.app.id)) }) : notFound();
}
