// The bot's weekly batches (Marketing stage 1c, 6 Dec 2026). GET: the recent weeks with how many
// posts each holds (for brands this person sees). POST { weekStart? } (admins): build or add to a
// week's batch now instead of waiting for Thursday night. Drafting takes a while, so it runs in
// the background; the batch shows "building" until it's done.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, postWhere } from "@/lib/marketing";
import { buildBatch } from "@/lib/marketingBot";
import { isMonday, nextWeekStart, weekLabel } from "@/lib/marketingBotCore";

export const dynamic = "force-dynamic";

const BUILD_MINUTES = 10;

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const batches = await prisma.marketingBatch.findMany({
    orderBy: { weekStart: "desc" }, take: 8,
    select: { id: true, weekStart: true, builtAt: true, buildingSince: true, emailedAt: true, approvedAt: true, error: true, approvedBy: { select: { name: true } } },
  });
  const counts = await prisma.marketingPost.groupBy({ by: ["batchId", "status"], where: { batchId: { in: batches.map(b => b.id) }, ...postWhere(m) }, _count: true });
  const fresh = Date.now() - BUILD_MINUTES * 60e3;
  return NextResponse.json({
    nextWeek: nextWeekStart(),
    batches: batches.map(b => ({
      ...b,
      label: weekLabel(b.weekStart),
      building: !!b.buildingSince && b.buildingSince.getTime() > fresh,
      error: m.admin ? b.error : b.error ? "Some brands couldn't be drafted" : null,
      counts: Object.fromEntries(counts.filter(c => c.batchId === b.id).map(c => [c.status, c._count])),
    })),
  });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can run the bot by hand" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { weekStart?: unknown };
  const weekStart = b.weekStart === undefined ? nextWeekStart() : b.weekStart;
  if (!isMonday(weekStart)) return NextResponse.json({ error: "Give the Monday the week starts on (YYYY-MM-DD)" }, { status: 400 });
  const thisMonday = new Date(`${nextWeekStart()}T12:00:00Z`);
  thisMonday.setUTCDate(thisMonday.getUTCDate() - 7);
  if (weekStart < thisMonday.toISOString().slice(0, 10)) return NextResponse.json({ error: "That week has passed" }, { status: 400 });
  const existing = await prisma.marketingBatch.findUnique({ where: { weekStart }, select: { approvedAt: true, buildingSince: true } });
  if (existing?.approvedAt) return NextResponse.json({ error: "That week's batch is already approved" }, { status: 409 });
  if (existing?.buildingSince && existing.buildingSince.getTime() > Date.now() - BUILD_MINUTES * 60e3) return NextResponse.json({ error: "The bot is already drafting that week" }, { status: 409 });
  const batch = await prisma.marketingBatch.upsert({ where: { weekStart }, create: { weekStart, createdById: m.userId, buildingSince: new Date() }, update: { buildingSince: new Date() }, select: { id: true } });
  void buildBatch(weekStart, { userId: m.userId })
    .catch(e => prisma.marketingBatch.update({ where: { id: batch.id }, data: { error: e instanceof Error ? e.message : String(e) } }))
    .finally(() => prisma.marketingBatch.update({ where: { id: batch.id }, data: { buildingSince: null } }).catch(() => {}));
  return NextResponse.json({ batchId: batch.id, weekStart, building: true }, { status: 202 });
}
