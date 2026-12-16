// Apps development stage 10 (16 Dec 2026): score or change one idea, decide it ({ decision: go|parked|no|new,
// note, group } — group is needed for Go on a new app), or remove it. Needs "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { decideIdea, deleteIdea, listIdeas, updateIdea } from "@/lib/devIdeas";
import { DEV_GROUPS, type DevGroup } from "@/lib/devAppsCore";
import { parseIdea, type IdeaDecision } from "@/lib/devIdeasCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function PATCH(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return notFound();
  const by = { id: who.id, name: who.name };
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if ("decision" in b) {
    if (!["new", "go", "parked", "no"].includes(String(b.decision))) return NextResponse.json({ error: "Go, park or not pursuing" }, { status: 400 });
    const group = DEV_GROUPS.some(g => g.key === b.group) ? (b.group as DevGroup) : null;
    const note = "note" in b ? (typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null) : undefined;
    const r = await decideIdea(id, b.decision as IdeaDecision, { note, group }, by);
    if (!r) return notFound();
    if ("error" in r) return NextResponse.json(r, { status: 400 });
    return NextResponse.json({ idea: r, ideas: await listIdeas() });
  }
  const p = parseIdea(b, false);
  if ("error" in p) return NextResponse.json(p, { status: 400 });
  const r = await updateIdea(id, p.patch, by);
  if (!r) return notFound();
  if ("error" in r) return NextResponse.json(r, { status: 400 });
  return NextResponse.json({ idea: r, ideas: await listIdeas() });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return notFound();
  return (await deleteIdea(id, { id: who.id, name: who.name })) ? NextResponse.json({ ok: true, ideas: await listIdeas() }) : notFound();
}
