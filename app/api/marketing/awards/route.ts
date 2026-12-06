// Marketing › Competitors, PR & bids: awards (stage 3d-3). GET: the awards (soonest deadline first,
// then past ones), the brands (and whether you approve each), and the case studies to choose from.
// POST: add an award.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, brandWhere, marketingUser, postWhere, seesBrand } from "@/lib/marketing";
import { awardInput, readEntry, readGaps } from "@/lib/marketingAwardsCore";
import { brandIdsOf } from "@/lib/marketingEmailCore";
import { AWARD_SELECT } from "@/lib/marketingAwards";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const list = await prisma.marketingAward.findMany({ where: postWhere(m), orderBy: [{ deadline: "asc" }, { id: "desc" }], take: 100, select: AWARD_SELECT });
  const bs = await prisma.marketingBrand.findMany({ where: brandWhere(m), orderBy: { name: "asc" }, select: { id: true, name: true } });
  const brands = [];
  for (const b of bs) brands.push({ ...b, approves: await approvesBrand(m, b.id) });
  const caseStudies = await prisma.caseStudy.findMany({ where: { archived: false }, orderBy: [{ startDate: "desc" }, { id: "desc" }], take: 200, select: { id: true, title: true, client: true, okToName: true, sectors: true, startDate: true } });
  return NextResponse.json({
    awards: list.map(a => ({ ...a, caseStudyIds: brandIdsOf(a.caseStudyIds), entry: readEntry(a.entry), gaps: readGaps(a.gaps) })),
    brands, aiReady: !!process.env.ANTHROPIC_API_KEY,
    caseStudies: caseStudies.map(c => ({ id: c.id, title: c.okToName ? c.title : `${c.title} (client not cleared to name)`, sectors: c.sectors, year: c.startDate ? new Date(c.startDate).getUTCFullYear() : null })),
  });
}

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({}));
  const brandId = Number(b.brandId);
  if (!Number.isInteger(brandId) || !(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return NextResponse.json({ error: "Which brand?" }, { status: 400 });
  const r = awardInput(b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const a = await prisma.marketingAward.create({ data: { ...r, brandId, caseStudyIds: JSON.stringify(r.caseStudyIds), createdById: m.userId }, select: AWARD_SELECT });
  return NextResponse.json({ ...a, caseStudyIds: r.caseStudyIds, entry: [] }, { status: 201 });
}
