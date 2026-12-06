// One Google review (Marketing stage 3b). PATCH { action }:
//   "save" { reply }  write or change the reply (anyone in Marketing; an approved one goes back to draft)
//   "draft"           the bot drafts a reply (one short Claude call), saved as a draft to check
//   "approve"         the brand's approver: the reply goes on Google straight away
//   "retry"           the approver: try a failed reply again
//   "skip" / "reopen" no reply needed, or back to needing one
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, marketingUser, seesBrand } from "@/lib/marketing";
import { draftReply, postReply } from "@/lib/marketingGbp";
import { replyInput } from "@/lib/marketingGbpCore";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const id = Number((await params).id);
  const r = Number.isInteger(id) ? await prisma.marketingReview.findUnique({ where: { id }, include: { brand: { select: { name: true } } } }) : null;
  if (!r || !(await seesBrand(m, r.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const done = ["replied"].includes(r.status);
  const out = async () => NextResponse.json(await prisma.marketingReview.findUnique({ where: { id } }));

  if (b.action === "save") {
    if (done) return NextResponse.json({ error: "It's already been replied to on Google" }, { status: 409 });
    const x = replyInput(b.reply);
    if ("error" in x) return NextResponse.json({ error: x.error }, { status: 400 });
    await prisma.marketingReview.update({ where: { id }, data: { replyDraft: x.reply, draftedBy: "person", draftedById: m.userId, status: "draft", approvedById: null, approvedAt: null, lastError: null } });
    return out();
  }
  if (b.action === "draft") {
    if (done) return NextResponse.json({ error: "It's already been replied to on Google" }, { status: 409 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "The bot isn't set up here: write the reply yourself" }, { status: 409 });
    try {
      const reply = await draftReply(id);
      await prisma.marketingReview.update({ where: { id }, data: { replyDraft: reply, draftedBy: "bot", draftedById: m.userId, status: "draft", approvedById: null, approvedAt: null, lastError: null } });
    } catch (e) { return NextResponse.json({ error: `The bot couldn't draft it: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }
    return out();
  }
  if (b.action === "skip" || b.action === "reopen") {
    if (b.action === "skip" && !["new", "draft", "failed"].includes(r.status)) return NextResponse.json({ error: "Only a review waiting for a reply can be marked" }, { status: 409 });
    if (b.action === "reopen" && r.status !== "skipped") return NextResponse.json({ error: "Only one marked as needing no reply can be reopened" }, { status: 409 });
    await prisma.marketingReview.update({ where: { id }, data: { status: b.action === "skip" ? "skipped" : r.replyDraft ? "draft" : "new" } });
    return out();
  }
  if (b.action === "approve" || b.action === "retry") {
    if (!(await approvesBrand(m, r.brandId))) return NextResponse.json({ error: "Only the brand's approver can do that" }, { status: 403 });
    if (b.action === "approve" && r.status !== "draft") return NextResponse.json({ error: "Only a drafted reply can be approved" }, { status: 409 });
    if (b.action === "retry" && r.status !== "failed") return NextResponse.json({ error: "Only a reply that failed can be tried again" }, { status: 409 });
    if (!r.replyDraft) return NextResponse.json({ error: "Write the reply first" }, { status: 409 });
    await prisma.marketingReview.update({ where: { id }, data: { status: "approved", approvedById: m.userId, approvedAt: new Date() } });
    await prisma.marketingAudit.create({ data: { action: "approved", userId: m.userId, brandName: r.brand.name, channel: "google_business", title: `Reply to ${r.reviewer}'s review` } }).catch(() => {});
    const sent = await postReply(id);
    const row = await prisma.marketingReview.findUnique({ where: { id } });
    return NextResponse.json({ ...row, note: sent.ok ? null : sent.error });
  }
  return NextResponse.json({ error: "Save, draft, approve, retry, skip or reopen?" }, { status: 400 });
}
