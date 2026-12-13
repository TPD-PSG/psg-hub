// Apps space, wave 2 (13 Dec 2026): one inbox item in full (its text or support thread) and what can be done to it
// now. Anyone who can see Apps may look; acting needs "Can act in the apps" (the actions route). Checked fresh.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { appByKey } from "@/lib/appsAccounts";
import { itemDetail } from "@/lib/appsActions";
import { isTargetId } from "@/lib/appsActionsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string; id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const { key, id } = await ctx.params;
  const app = appByKey(key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  if (!isTargetId(id) || id.startsWith("account-")) return NextResponse.json({ error: "No such item" }, { status: 404 });
  const r = await itemDetail(app, id);
  // Only those who can act see the buttons
  return NextResponse.json(r.ok ? { item: { ...r.item, actions: who.canManage ? r.item.actions : [] }, canManage: who.canManage } : { error: r.reason }, { status: r.ok ? 200 : 502, headers: { "cache-control": "no-store" } });
}
