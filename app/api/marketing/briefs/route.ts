// "Brief the bot" (Marketing stage 1c, 6 Dec 2026). GET lists briefs not yet drafted; POST adds one
// { text, brandId?, productionId?, draftNow? }. The bot picks them up in the next batch; with
// draftNow (19 Dec 2026) it drafts the brief there and then into next week's batch, and if it
// can't, the brief waits for Thursday as before.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser, productionWhere, seesBrand } from "@/lib/marketing";
import { draftBriefNow } from "@/lib/marketingBot";

export const dynamic = "force-dynamic";
// Drafting straight away can take the bot a little while
export const maxDuration = 120;

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const briefs = await prisma.marketingBrief.findMany({
    where: { usedAt: null, ...(m.limit === null ? {} : { brand: brandWhere(m) }) },
    select: { id: true, text: true, createdAt: true, brand: { select: { id: true, name: true, color: true } }, production: { select: { id: true, name: true } }, createdBy: { select: { id: true, name: true } } },
    orderBy: { id: "desc" },
  });
  return NextResponse.json(briefs);
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({})) as { text?: unknown; brandId?: unknown; productionId?: unknown; draftNow?: unknown };
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text) return NextResponse.json({ error: "Write what you'd like posted" }, { status: 400 });
  if (text.length > 2000) return NextResponse.json({ error: "Keep the brief under 2,000 characters" }, { status: 400 });
  const brandId = b.brandId == null || b.brandId === "" ? null : Number(b.brandId);
  if (brandId === null && m.limit !== null) return NextResponse.json({ error: "Choose the brand" }, { status: 400 });
  if (brandId !== null && (!Number.isInteger(brandId) || !(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } })))) {
    return NextResponse.json({ error: "Brand not found" }, { status: 400 });
  }
  const productionId = b.productionId == null || b.productionId === "" ? null : Number(b.productionId);
  if (productionId !== null && !(await prisma.production.findFirst({ where: { id: productionId, ...productionWhere(m) }, select: { id: true } }))) {
    return NextResponse.json({ error: "Production not found" }, { status: 400 });
  }
  const brief = await prisma.marketingBrief.create({ data: { text, brandId, productionId, createdById: m.userId }, select: { id: true } });
  if (b.draftNow !== true) return NextResponse.json(brief, { status: 201 });
  const r = await draftBriefNow(brief.id);
  return NextResponse.json({ ...brief, drafted: r.ok ? { posts: r.posts, batchId: r.batchId, weekStart: r.weekStart } : null, error: r.ok ? undefined : r.error }, { status: 201 });
}
