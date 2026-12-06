// One week's batch for the Approvals screen (Marketing stage 1d, 6 Dec 2026): its posts (those
// waiting first) and, for each brand, whether this person may approve it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, marketingUser, postWhere } from "@/lib/marketing";
import { POST_INCLUDE } from "@/lib/marketingPosts";
import { weekLabel } from "@/lib/marketingBotCore";

export const dynamic = "force-dynamic";

const ORDER: Record<string, number> = { in_batch: 0, sent_back: 1, scheduled: 2, approved: 2, posted: 3, failed: 1, cancelled: 4 };

export async function GET(_req: Request, { params }: { params: Promise<{ batchId: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const id = Number((await params).batchId);
  const batch = Number.isInteger(id) ? await prisma.marketingBatch.findUnique({ where: { id }, select: { id: true, weekStart: true, builtAt: true, approvedAt: true, note: true, approvedBy: { select: { name: true } } } }) : null;
  if (!batch) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const posts = await prisma.marketingPost.findMany({ where: { batchId: id, ...postWhere(m) }, include: POST_INCLUDE, orderBy: [{ scheduledAt: "asc" }, { id: "asc" }] });
  posts.sort((a, b) => (ORDER[a.status] ?? 5) - (ORDER[b.status] ?? 5));
  const brandIds = [...new Set(posts.map(p => p.brandId).filter((x): x is number => x != null))];
  const approves: Record<number, boolean> = {};
  for (const b of brandIds) approves[b] = await approvesBrand(m, b);
  return NextResponse.json({ ...batch, label: weekLabel(batch.weekStart), posts, approves });
}
