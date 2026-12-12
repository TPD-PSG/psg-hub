// Finance › Projections stage 6 (13 Dec 2026): change one saved purchase test (any of its fields, or { on }
// to switch it in or out of "with the ideas"), or delete it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { checkFullIdea } from "@/lib/projectionsIdeaApi";
import { ideaOf, loadVersion, positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; ideaId: string }> };

async function find(ctx: Ctx) {
  const { id, ideaId } = await ctx.params;
  const vid = positiveId(id), iid = positiveId(ideaId);
  const v = vid ? await loadVersion(vid) : null;
  const idea = v?.ideas.find(i => i.id === iid);
  return v && idea ? { v, idea } : null;
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const f = await find(ctx);
  if (!f) return NextResponse.json({ error: "That idea isn't there any more" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const keys = Object.keys(b);
  if (keys.length === 1 && keys[0] === "on") {
    await prisma.projectionIdea.update({ where: { id: f.idea.id }, data: { on: b.on === true } });
    return NextResponse.json({ ok: true });
  }
  // a change is checked as the whole idea (what's sent over what's saved)
  const c = await checkFullIdea(f.v, { ...ideaOf(f.idea), ...b });
  if ("error" in c) return NextResponse.json(c, { status: 400 });
  await prisma.projectionIdea.update({ where: { id: f.idea.id }, data: { ...c.idea, ...(b.on !== undefined ? { on: b.on === true } : {}) } });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const f = await find(ctx);
  if (!f) return NextResponse.json({ error: "That idea isn't there any more" }, { status: 404 });
  await prisma.projectionIdea.delete({ where: { id: f.idea.id } });
  return NextResponse.json({ ok: true });
}
