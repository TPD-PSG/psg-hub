// Finance › Projections quarterly reviews (13 Dec 2026): GET ?projectionId= lists the year's four quarters
// with their reviews; POST { projectionId, quarter } starts one for a quarter that has ended (against the
// year's main version). The daily job also starts them when a quarter ends.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { MAIN_SELECT, pickMain } from "@/lib/projectionsData";
import { reviewFigures } from "@/lib/projectionsReview";
import { quartersOf } from "@/lib/projectionsReviewCore";
import { londonToday } from "@/lib/today";
import { loadVersion } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = Number(req.nextUrl.searchParams.get("projectionId"));
  const p = Number.isInteger(id) && id > 0 ? await prisma.projection.findUnique({ where: { id }, select: { id: true, yearEnd: true, reviews: { select: { id: true, quarter: true, signedAt: true, summary: true, createdAt: true } } } }) : null;
  if (!p) return NextResponse.json({ error: "That year isn't there any more" }, { status: 404 });
  const today = londonToday();
  return NextResponse.json({
    canEdit: who.canEdit, admin: who.admin,
    quarters: quartersOf(p.yearEnd.toISOString().slice(0, 10)).map(q => {
      const r = p.reviews.find(x => x.quarter === q.quarter);
      return { ...q, ended: q.end < today, review: r ? { id: r.id, signed: !!r.signedAt, started: !!r.summary.trim() } : null };
    }),
  });
}

export async function POST(req: NextRequest) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { projectionId?: unknown; quarter?: unknown };
  const quarter = Number(b.quarter);
  const p = await prisma.projection.findUnique({ where: { id: Number(b.projectionId) || 0 }, select: { id: true, yearEnd: true, ...MAIN_SELECT } });
  if (!p) return NextResponse.json({ error: "That year isn't there any more" }, { status: 404 });
  const q = quartersOf(p.yearEnd.toISOString().slice(0, 10)).find(x => x.quarter === quarter);
  if (!q) return NextResponse.json({ error: "Choose quarter 1 to 4" }, { status: 400 });
  if (q.end >= londonToday()) return NextResponse.json({ error: "That quarter hasn't ended yet" }, { status: 400 });
  const had = await prisma.projectionReview.findUnique({ where: { projectionId_quarter: { projectionId: p.id, quarter } }, select: { id: true } });
  if (had) return NextResponse.json({ id: had.id });
  const top = pickMain(p);
  const v = top ? await loadVersion(top.id) : null;
  if (!v) return NextResponse.json({ error: "This year has no version to review against" }, { status: 400 });
  const figures = await reviewFigures(v, quarter);
  const r = await prisma.projectionReview.create({ data: { projectionId: p.id, quarter, quarterEnd: new Date(`${q.end}T00:00:00Z`), versionId: v.id, figures: JSON.stringify(figures), figuresAt: new Date(), createdById: who.userId } });
  return NextResponse.json({ id: r.id });
}
