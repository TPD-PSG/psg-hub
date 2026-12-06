// Marketing record (stage 1d, 6 Dec 2026): who approved or sent back what and when, and (from stage
// 1e) what was posted where. ?postId= gives one post's history to anyone who can see the post;
// without it, the latest 200 entries (admins).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";

export const dynamic = "force-dynamic";

const SELECT = { id: true, at: true, action: true, postId: true, batchId: true, brandName: true, channel: true, title: true, detail: true, user: { select: { id: true, name: true } } } as const;

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const postId = req.nextUrl.searchParams.get("postId");
  if (postId) {
    const post = await prisma.marketingPost.findUnique({ where: { id: Number(postId) || 0 }, select: { id: true, brandId: true } });
    if (!post || !(await seesBrand(m, post.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(await prisma.marketingAudit.findMany({ where: { postId: post.id }, select: SELECT, orderBy: { id: "desc" } }));
  }
  if (!m.admin) return NextResponse.json({ error: "Only admins can see the whole record" }, { status: 403 });
  return NextResponse.json(await prisma.marketingAudit.findMany({ select: SELECT, orderBy: { id: "desc" }, take: 200 }));
}
