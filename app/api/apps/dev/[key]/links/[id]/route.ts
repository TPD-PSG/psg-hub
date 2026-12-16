// Apps development stage 10 (16 Dec 2026): remove a link touching this app. Needs "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { allLinks, deleteLink } from "@/lib/devIdeas";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string; id: string }> };

export async function DELETE(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const { key, id } = await ctx.params;
  const app = await getDevApp(key);
  const n = Number(id);
  if (!app || !Number.isInteger(n) || n < 1) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return (await deleteLink(n, app.id, { id: who.id, name: who.name })) ? NextResponse.json({ ok: true, links: await allLinks() }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
