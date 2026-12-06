// Approve a week's batch (Marketing stage 1d, 6 Dec 2026). POST { approve: [ids], sendBack: [ids],
// note }. Ticked posts are scheduled for their set time; unticked ones go back to the bot with the
// note and come back redrafted in the next batch. Only a brand's approvers (or, with none named,
// admins) can approve its posts. Every decision is logged. Nothing here posts anything.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, marketingUser, postWhere } from "@/lib/marketing";
import { unclearedAssets } from "@/lib/marketingAssets";
import { briefsForApprovedPosts } from "@/lib/marketingWebBriefs";

export const dynamic = "force-dynamic";

const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(Number).filter(n => Number.isInteger(n) && n > 0))] : []);

export async function POST(req: NextRequest, { params }: { params: Promise<{ batchId: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const batchId = Number((await params).batchId);
  const batch = Number.isInteger(batchId) ? await prisma.marketingBatch.findUnique({ where: { id: batchId }, select: { id: true } }) : null;
  if (!batch) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { approve?: unknown; sendBack?: unknown; note?: unknown };
  const approve = ids(b.approve);
  const sendBack = ids(b.sendBack).filter(i => !approve.includes(i));
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 2000) : "";
  if (!approve.length && !sendBack.length) return NextResponse.json({ error: "Nothing chosen" }, { status: 400 });
  if (sendBack.length && !note) return NextResponse.json({ error: "Add a note so the bot knows what to change" }, { status: 400 });

  const posts = await prisma.marketingPost.findMany({
    where: { id: { in: [...approve, ...sendBack] }, batchId, status: "in_batch", ...postWhere(m) },
    select: { id: true, title: true, brandId: true, channel: true, scheduledAt: true, brand: { select: { name: true } }, assets: { select: { assetId: true } } },
  });
  if (posts.length !== approve.length + sendBack.length) return NextResponse.json({ error: "Some of these posts aren't waiting in this batch any more. Reload and try again." }, { status: 409 });
  for (const brandId of new Set(posts.map(p => p.brandId))) {
    if (brandId == null || !(await approvesBrand(m, brandId))) {
      const name = posts.find(p => p.brandId === brandId)?.brand?.name ?? "posts with no brand";
      return NextResponse.json({ error: `You're not an approver for ${name}` }, { status: 403 });
    }
  }
  const now = new Date();
  const toApprove = posts.filter(p => approve.includes(p.id));
  const late = toApprove.filter(p => !p.scheduledAt || p.scheduledAt <= now);
  if (late.length) return NextResponse.json({ error: `Give these a time that hasn't passed first: ${late.map(p => p.title).join(", ")}` }, { status: 400 });
  // The pictures must still be cleared (a show's sign-off can be withdrawn after drafting)
  const uncleared = await unclearedAssets(toApprove.flatMap(p => p.assets.map(a => a.assetId)));
  if (uncleared.length) return NextResponse.json({ error: `These pictures aren't cleared any more: ${uncleared.join(", ")}. Take them off the post or send it back.` }, { status: 400 });

  const log = (p: (typeof posts)[number], action: string, detail: string | null) => ({ userId: m.userId, action, postId: p.id, batchId, brandName: p.brand?.name ?? null, channel: p.channel, title: p.title, detail });
  await prisma.$transaction([
    prisma.marketingPost.updateMany({ where: { id: { in: toApprove.map(p => p.id) } }, data: { status: "scheduled", sentBackNote: null } }),
    prisma.marketingPost.updateMany({ where: { id: { in: sendBack } }, data: { status: "sent_back", sentBackNote: note } }),
    prisma.marketingAudit.createMany({
      data: [
        ...toApprove.map(p => log(p, "approved", `Scheduled for ${p.scheduledAt!.toISOString()}`)),
        ...posts.filter(p => sendBack.includes(p.id)).map(p => log(p, "sent_back", note)),
      ],
    }),
  ]);
  // Approved blog and case-study posts become website briefs for Claude Code (stage 2c)
  const briefs = await briefsForApprovedPosts(toApprove.map(p => p.id), m.userId);
  // The batch is done once nothing in it is waiting
  const left = await prisma.marketingPost.count({ where: { batchId, status: "in_batch" } });
  if (!left) await prisma.marketingBatch.update({ where: { id: batchId }, data: { approvedAt: now, approvedById: m.userId, note: note || null } });
  return NextResponse.json({ approved: toApprove.length, sentBack: sendBack.length, waiting: left, briefs });
}
