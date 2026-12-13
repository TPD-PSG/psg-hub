// Finance › Projections (13 Dec 2026): roll the real figures in. GET = what it would do (nothing changes);
// POST = save it as the year's next version (the one it came from stays as it was).
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { sideOf } from "@/lib/projectionsExtras";
import { rollPlan, rolled, saveRollIn } from "@/lib/projectionsRollIn";
import { loadVersion, positiveId } from "@/lib/projectionsVersion";
import { dayAfter } from "@/lib/projectionsReviewCore";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const gone = () => NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });

export async function GET(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = positiveId((await ctx.params).id);
  const v = id ? await loadVersion(id) : null;
  if (!v) return gone();
  const plan = await rollPlan(v);
  const [before, after] = await Promise.all([sideOf(v), sideOf(rolled(v, plan))]);
  return NextResponse.json({
    weeks: plan.weeks, through: plan.through, changed: plan.changes.size, added: plan.added.map(a => ({ name: a.name, code: a.code, total: Math.round(a.amounts.reduce((x, y) => x + y, 0) * 100) / 100 })),
    uncoded: plan.uncoded, before: before.summary, after: after.summary,
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const id = positiveId((await ctx.params).id);
  const v = id ? await loadVersion(id) : null;
  if (!v) return gone();
  const b = await req.json().catch(() => ({})) as { label?: unknown; to?: unknown };
  // { to: "YYYY-MM-DD" }: only to that day (a quarter end, from a quarterly review)
  const to = typeof b.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.to) ? dayAfter(b.to) : null;
  const plan = await rollPlan(v, to && to < londonToday() ? to : londonToday());
  if (!plan.weeks) return NextResponse.json({ error: "None of this version's weeks are over yet, so there are no real figures to roll in" }, { status: 400 });
  const nv = await saveRollIn(v, who.userId, plan, typeof b.label === "string" ? b.label : undefined);
  return NextResponse.json({ versionId: nv.id, label: nv.label });
}
