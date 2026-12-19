// Reject one marketing post (19 Dec 2026). POST { note, redraft }.
// redraft true: the approver says what they want instead, and the bot redrafts that post straight
// away (same channel, back into its batch to approve). If the bot can't, the post stays sent back and
// the weekly run redrafts it. redraft false: the post is dropped (cancelled), with the note kept.
// Only the brand's approvers can reject, and only a post waiting in a batch or approved but not yet
// posted. A post already sent back can be redrafted now too (the Approvals bar sends several back
// with one note, then redrafts each straight away). Every rejection is logged. Nothing here posts.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, marketingUser, seesBrand } from "@/lib/marketing";
import { redraftPost } from "@/lib/marketingBot";

export const dynamic = "force-dynamic";
// The bot can take a little while to write
export const maxDuration = 120;

const REJECTABLE = ["in_batch", "scheduled", "approved", "failed"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const id = Number((await params).id);
  const p = Number.isInteger(id)
    ? await prisma.marketingPost.findUnique({ where: { id }, select: { id: true, status: true, brandId: true, batchId: true, channel: true, title: true, brand: { select: { name: true } } } })
    : null;
  if (!p || !(await seesBrand(m, p.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (p.brandId == null || !(await approvesBrand(m, p.brandId))) return NextResponse.json({ error: `You're not an approver for ${p.brand?.name ?? "this post"}` }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { note?: unknown; redraft?: unknown };
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 2000) : "";
  const redraft = b.redraft !== false;
  if (!REJECTABLE.includes(p.status) && !(redraft && p.status === "sent_back")) {
    return NextResponse.json({ error: p.status === "posted" || p.status === "posting" ? "This has already gone out" : "Only posts waiting for approval or scheduled can be rejected" }, { status: 409 });
  }
  if (redraft && !note) return NextResponse.json({ error: "Say what you want instead, so the bot knows what to write" }, { status: 400 });

  const log = { userId: m.userId, postId: p.id, batchId: p.batchId, brandName: p.brand?.name ?? null, channel: p.channel, title: p.title };
  // Only if it hasn't changed since it was read (e.g. the poster picked it up). A post already sent
  // back just takes the new note (the send-back was logged when it happened).
  const moved = p.status === "sent_back"
    ? (await prisma.marketingPost.updateMany({ where: { id: p.id, status: "sent_back" }, data: { sentBackNote: note } })).count > 0
    : await prisma.$transaction(async tx => {
    const n = await tx.marketingPost.updateMany({
      where: { id: p.id, status: p.status },
      data: redraft ? { status: "sent_back", sentBackNote: note } : { status: "cancelled", sentBackNote: note || null },
    });
    if (!n.count) return false;
    await tx.marketingAudit.create({ data: { ...log, action: redraft ? "sent_back" : "rejected", detail: note || null } });
    return true;
  });
  if (!moved) return NextResponse.json({ error: "This post changed while you were looking at it. Reload and try again." }, { status: 409 });
  if (!redraft) return NextResponse.json({ rejected: true });

  const r = await redraftPost(p.id);
  if (!r.ok) return NextResponse.json({ redrafted: false, error: r.error }, { status: 502 });
  return NextResponse.json({ redrafted: true, title: r.title });
}
