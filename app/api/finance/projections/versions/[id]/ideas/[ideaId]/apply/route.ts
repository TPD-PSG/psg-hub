// Finance › Projections stage 6 (13 Dec 2026): "Add to the projection" — a purchase test becomes ordinary
// lines in its version (the purchase on its fixed-asset code; on finance, the finance coming in and the
// monthly payments on Hire Purchase 2310; the VAT back as a VAT line when the version doesn't work VAT
// out). The idea is kept, marked as added, and no longer counted in the tests.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { lockCheck } from "@/lib/projectionsLock";
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";
import { linesToAdd } from "@/lib/projectionsIdeas";
import { ideaOf, loadVersion, positiveId } from "@/lib/projectionsVersion";
import { weekDates } from "@/lib/projectionsCash";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; ideaId: string }> };

export async function POST(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const locked = await lockCheck((await ctx.params).id);
  if (locked) return locked;
  const { id, ideaId } = await ctx.params;
  const vid = positiveId(id), iid = positiveId(ideaId);
  const v = vid ? await loadVersion(vid) : null;
  const idea = v?.ideas.find(i => i.id === iid);
  if (!v || !idea) return NextResponse.json({ error: "That idea isn't there any more" }, { status: 404 });
  if (idea.appliedAt) return NextResponse.json({ error: "That idea is already in the projection" }, { status: 400 });
  const codes = new Set((await nominalList(await bookOfEntity(v.projection.entityId), true)).map(n => n.code));
  const hp = codes.has("2310") ? "2310" : "2300";
  const dates = weekDates(v.firstWeek.toISOString().slice(0, 10), v.weeks);
  const add = linesToAdd(ideaOf(idea), dates, v.projection.vatStagger, v.vatWorked, hp);
  const top = v.lines.reduce((m, l) => Math.max(m, l.sortOrder), 0);
  await prisma.$transaction([
    ...add.map((l, n) => prisma.projectionLine.create({ data: { versionId: v.id, section: l.section, dir: l.dir, nominalCode: l.nominalCode, name: l.name.slice(0, 80), partEntityId: idea.partEntityId, vat: l.vat, amounts: JSON.stringify(l.amounts), sortOrder: top + 1 + n } })),
    prisma.projectionIdea.update({ where: { id: idea.id }, data: { appliedAt: new Date(), on: false } }),
  ]);
  return NextResponse.json({ ok: true, lines: add.length });
}
