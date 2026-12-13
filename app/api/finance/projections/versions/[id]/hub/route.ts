// Finance › Projections stage 5 (13 Dec 2026): what the Hub knows for a version's weeks, offered not forced.
// GET: Cash flow's money due in and out and the weighted pipeline, by source and part, from this week on,
// with the bank balance against the projection. POST { key, lineId }: "Use these" — puts that source's
// weeks onto the line from this week on (earlier weeks kept; a rule becomes typed) and remembers it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { lockCheck } from "@/lib/projectionsLock";
import { hubFiguresFor } from "@/lib/projectionsHub";
import { applySource } from "@/lib/projectionsHubCore";
import { gridOf, loadVersion, positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function load(ctx: Ctx) {
  const id = positiveId((await ctx.params).id);
  const v = id ? await loadVersion(id) : null;
  if (!v) return null;
  const grid = gridOf(v);
  return { v, grid, hub: await hubFiguresFor(v, grid.dates, grid.opening) };
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const f = await load(ctx);
  if (!f) return bad("That version isn't there any more", 404);
  const { v, grid, hub } = f;
  const remembered = new Map(v.lines.filter(l => l.hubSource).map(l => [l.hubSource!, l.id]));
  return NextResponse.json({
    from: hub.from, unassigned: hub.unassigned, fromWeek: hub.from == null ? null : grid.dates[hub.from], parts: hub.parts, bank: hub.bank,
    sources: hub.sources.map(s => {
      const lineId = remembered.get(s.key) ?? null;
      const line = lineId ? grid.lines.find(l => l.id === lineId) : null;
      const onLine = line && hub.from != null ? Math.round(line.amounts.slice(hub.from).reduce((a, b) => a + b, 0) * 100) / 100 : null;
      return { ...s, items: s.items.slice(0, 60), more: Math.max(0, s.items.length - 60), lineId, onLine };
    }),
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const locked = await lockCheck((await ctx.params).id);
  if (locked) return locked;
  const f = await load(ctx);
  if (!f) return bad("That version isn't there any more", 404);
  const { v, grid, hub } = f;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const s = hub.sources.find(x => x.key === b.key);
  if (!s || hub.from == null) return bad("The Hub has nothing for that any more: refresh and look again");
  const lineId = positiveId(b.lineId);
  const line = lineId ? v.lines.find(l => l.id === lineId) : null;
  if (!line) return bad("Choose a line in this version");
  if ((line.dir === "in" ? "in" : "out") !== s.dir) return bad(s.dir === "in" ? "That's money coming in: choose a money-in line" : "That's money going out: choose a money-out line");
  const current = grid.lines.find(l => l.id === line.id)!.amounts;
  const amounts = applySource(current, s.amounts, hub.from);
  // the same source on another line moves to this one
  await prisma.$transaction([
    prisma.projectionLine.updateMany({ where: { versionId: v.id, hubSource: s.key, id: { not: line.id } }, data: { hubSource: null } }),
    prisma.projectionLine.update({ where: { id: line.id }, data: { amounts: JSON.stringify(amounts), rule: "typed", ruleData: null, hubSource: s.key } }),
  ]);
  return NextResponse.json({ ok: true, from: hub.from, total: s.total });
}
