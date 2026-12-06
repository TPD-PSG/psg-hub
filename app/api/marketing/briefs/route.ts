// "Brief the bot" (Marketing stage 1c, 6 Dec 2026). GET lists briefs not yet drafted; POST adds one
// { text, brandId?, productionId? }. The bot picks them up in the next batch.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser, productionWhere, seesBrand } from "@/lib/marketing";

export const dynamic = "force-dynamic";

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
  const b = await req.json().catch(() => ({})) as { text?: unknown; brandId?: unknown; productionId?: unknown };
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
  return NextResponse.json(brief, { status: 201 });
}
