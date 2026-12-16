// Apps development stage 10 (16 Dec 2026): add a link between this app and another ({ other, dir: "out" = this
// app feeds the other | "in", note }). Needs "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { addLink, allLinks } from "@/lib/devIdeas";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = await getDevApp((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof b.other !== "string" || !b.other) return NextResponse.json({ error: "Pick the other app" }, { status: 400 });
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 200) : null;
  const [from, to] = b.dir === "in" ? [b.other, app.key] : [app.key, b.other];
  const r = await addLink(from, to, note, { id: who.id, name: who.name });
  if ("error" in r) return NextResponse.json(r, { status: 400 });
  return NextResponse.json({ link: r, links: await allLinks() }, { status: 201 });
}
