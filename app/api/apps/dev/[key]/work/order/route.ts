// Apps development stage 3 (15 Dec 2026): put one work column in a new order ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp, reorderWork } from "@/lib/devApps";
import { WORK_KEYS, type WorkStatus } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const b = await req.json().catch(() => null) as { status?: unknown; ids?: unknown } | null;
  const ids = Array.isArray(b?.ids) ? b.ids.filter((n): n is number => Number.isInteger(n)).slice(0, 500) : null;
  if (!WORK_KEYS.includes(b?.status as WorkStatus) || !ids) return NextResponse.json({ error: "Send a column and the items in order" }, { status: 400 });
  await reorderWork(app.id, b!.status as WorkStatus, ids);
  return NextResponse.json({ ok: true });
}
