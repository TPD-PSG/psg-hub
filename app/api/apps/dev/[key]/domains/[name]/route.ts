// Apps development stage 6 (15 Dec 2026): take a domain off an app ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { deleteDomain, getDevApp } from "@/lib/devApps";
import { cleanDomain } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, ctx: { params: Promise<{ key: string; name: string }> }) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const { key, name } = await ctx.params;
  const app = await getDevApp(key);
  const d = cleanDomain(decodeURIComponent(name));
  if (!app || !d || !(await deleteDomain(app.id, d, { id: who.id, name: who.name }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
