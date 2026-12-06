// Track a keyword for a brand (stage 2b): POST { brandId, term, targetPage? }. Anyone with Marketing
// who can see the brand. Up to 50 keywords a brand.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { MAX_KEYWORDS, cleanPage, cleanTerm } from "@/lib/marketingSeoCore";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const body = await req.json().catch(() => ({})) as { brandId?: unknown; term?: unknown; targetPage?: unknown };
  const brandId = Number(body.brandId) || 0;
  if (!(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.count({ where: { id: brandId } }))) return NextResponse.json({ error: "Brand not found" }, { status: 404 });
  const term = cleanTerm(body.term);
  if (!term) return NextResponse.json({ error: "A keyword is 2 to 80 characters" }, { status: 400 });
  const targetPage = cleanPage(body.targetPage);
  if (targetPage === false) return NextResponse.json({ error: "The page must be a full web address (https://…)" }, { status: 400 });
  if ((await prisma.marketingKeyword.count({ where: { brandId } })) >= MAX_KEYWORDS) return NextResponse.json({ error: `Up to ${MAX_KEYWORDS} keywords a brand` }, { status: 400 });
  const k = await prisma.marketingKeyword.create({ data: { brandId, term, targetPage, createdById: m.userId } }).catch(() => null);
  if (!k) return NextResponse.json({ error: "That keyword is already tracked" }, { status: 409 });
  return NextResponse.json(k, { status: 201 });
}
