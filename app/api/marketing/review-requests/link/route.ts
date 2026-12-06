// A brand's Google review link (Marketing stage 3c, admins): the "write a review" link from the
// brand's Google Business Profile (Ask for reviews › Share review form). Empty clears it, and the
// brand's Google location's link (stage 3b) is used instead, if there is one.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { validReviewUrl } from "@/lib/marketingReviewRequestCore";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const brandId = Number(b.brandId);
  if (!Number.isInteger(brandId) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return NextResponse.json({ error: "Which brand?" }, { status: 400 });
  const link = typeof b.link === "string" ? b.link.trim() : "";
  if (link && !validReviewUrl(link)) return NextResponse.json({ error: "That isn't a Google review link: it starts https://g.page/ or https://search.google.com/" }, { status: 400 });
  await prisma.marketingBrand.update({ where: { id: brandId }, data: { reviewLink: link || null } });
  return NextResponse.json({ ok: true });
}
