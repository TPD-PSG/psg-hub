// Finance › Projections stage 6 (13 Dec 2026): purchase tests for a version.
// GET: the cash as it is and with the ideas switched on (weekly closing, lowest point, year end), and each
// idea's effect alone. GET ?try=<idea as JSON> is a quick test (nothing saved, so a look-up view-only people
// can make too): the answer includes it with the ideas switched on. POST { ...idea } saves an idea.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { checkFullIdea, testAnswer } from "@/lib/projectionsIdeaApi";
import { loadVersion, positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const gone = () => NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });

export async function GET(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = positiveId((await ctx.params).id);
  const v = id ? await loadVersion(id) : null;
  if (!v) return gone();
  const tryIt = req.nextUrl.searchParams.get("try");
  if (!tryIt) return NextResponse.json(testAnswer(v));
  let b: Record<string, unknown> = {};
  try { b = JSON.parse(tryIt); } catch { /* checked below */ }
  const c = await checkFullIdea(v, b && typeof b === "object" ? b : {});
  if ("error" in c) return NextResponse.json(c, { status: 400 });
  return NextResponse.json(testAnswer(v, c.idea));
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const id = positiveId((await ctx.params).id);
  const v = id ? await loadVersion(id) : null;
  if (!v) return gone();
  const c = await checkFullIdea(v, b);
  if ("error" in c) return NextResponse.json(c, { status: 400 });
  const last = await prisma.projectionIdea.aggregate({ where: { versionId: v.id }, _max: { sortOrder: true } });
  const row = await prisma.projectionIdea.create({ data: { ...c.idea, versionId: v.id, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  return NextResponse.json({ id: row.id });
}
