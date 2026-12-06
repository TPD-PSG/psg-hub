// One website brief (stage 2c). PUT { copied: true } notes it was copied for Claude Code;
// { status: "live", liveUrl } marks it on the website (a blog post is then marked posted with that
// address, an SEO to-do done); { status: "dismissed" } drops it; { status: "ready" } brings it back.
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { cleanPage } from "@/lib/marketingSeoCore";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const w = await prisma.marketingWebBrief.findUnique({ where: { id: Number((await ctx.params).id) || 0 }, select: { id: true, brandId: true, status: true, sourceType: true, sourceId: true, title: true, brand: { select: { name: true } } } });
  if (!w || !(await seesBrand(m, w.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({})) as { copied?: unknown; status?: unknown; liveUrl?: unknown };
  const now = new Date();

  if (body.copied === true) {
    if (w.status === "live" || w.status === "dismissed") return NextResponse.json({ error: "This brief is finished" }, { status: 409 });
    return NextResponse.json(await prisma.marketingWebBrief.update({ where: { id: w.id }, data: { status: "copied", copiedAt: now, copiedById: m.userId } }));
  }
  const status = String(body.status ?? "");
  if (status === "live") {
    const url = cleanPage(body.liveUrl);
    if (!url) return NextResponse.json({ error: "Give the web address where it's live (https://…)" }, { status: 400 });
    const ops: Prisma.PrismaPromise<unknown>[] = [prisma.marketingWebBrief.update({ where: { id: w.id }, data: { status: "live", liveUrl: url, doneAt: now, doneById: m.userId } })];
    if (w.sourceType === "post" && w.sourceId) {
      const p = await prisma.marketingPost.findUnique({ where: { id: w.sourceId }, select: { id: true, status: true, channel: true, batchId: true, title: true } });
      if (p && p.status !== "posted" && p.status !== "cancelled") {
        ops.push(
          prisma.marketingPost.update({ where: { id: p.id }, data: { status: "posted", publishedAt: now, postedUrl: url, lastError: null, postingSince: null } }),
          prisma.marketingAudit.create({ data: { userId: m.userId, action: "posted", postId: p.id, batchId: p.batchId, brandName: w.brand.name, channel: p.channel, title: p.title, detail: `On the website: ${url}` } }),
        );
      }
    }
    if (w.sourceType === "seo_task" && w.sourceId) {
      ops.push(prisma.marketingSeoTask.updateMany({ where: { id: w.sourceId, status: "open" }, data: { status: "done", doneAt: now, doneById: m.userId } }));
    }
    await prisma.$transaction(ops);
    return NextResponse.json({ ok: true });
  }
  if (status === "dismissed" || status === "ready") {
    return NextResponse.json(await prisma.marketingWebBrief.update({ where: { id: w.id }, data: status === "ready" ? { status, doneAt: null, doneById: null, liveUrl: null } : { status, doneAt: now, doneById: m.userId } }));
  }
  return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
}
