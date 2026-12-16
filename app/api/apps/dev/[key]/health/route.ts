// Apps development stage 9 (16 Dec 2026): an app's Health tab. GET with the Apps tick; PATCH the check settings
// (check address, checks on, public status page, how to roll back) and POST "check now" need "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { healthTab, runHealthChecks, saveHealthSettings, type HealthSettings } from "@/lib/devHealth";
import { checkUrlProblem } from "@/lib/devHealthCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return notFound();
  return NextResponse.json(await healthTab(app.id), { headers: { "cache-control": "no-store" } });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return notFound();
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const s: HealthSettings = {};
  if ("checkUrl" in b) {
    const v = typeof b.checkUrl === "string" ? b.checkUrl.trim() : "";
    if (v) { const p = checkUrlProblem(v); if (p) return NextResponse.json({ error: p }, { status: 400 }); }
    s.checkUrl = v ? v.slice(0, 300) : null;
  }
  if ("checkOn" in b) s.checkOn = b.checkOn === true;
  if ("statusPage" in b) s.statusPage = b.statusPage === true;
  if ("rollback" in b) s.rollback = typeof b.rollback === "string" && b.rollback.trim() ? b.rollback.trim().slice(0, 4000) : null;
  await saveHealthSettings(app.id, s, { id: who.id, name: who.name });
  return NextResponse.json(await healthTab(app.id));
}

export async function POST(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return notFound();
  const [r] = await runHealthChecks({ key: app.key });
  if (!r) return NextResponse.json({ error: "This app isn't checked: it needs to be launching or live, with checks on and an address" }, { status: 400 });
  return NextResponse.json({ result: r, ...(await healthTab(app.id)) });
}
