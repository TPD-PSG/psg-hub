// Add an SEO to-do by hand (stage 2b): POST { brandId, issue, fix?, page? }.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { cleanPage } from "@/lib/marketingSeoCore";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const body = await req.json().catch(() => ({})) as { brandId?: unknown; issue?: unknown; fix?: unknown; page?: unknown };
  const brandId = Number(body.brandId) || 0;
  if (!(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.count({ where: { id: brandId } }))) return NextResponse.json({ error: "Brand not found" }, { status: 404 });
  const issue = String(body.issue ?? "").trim().slice(0, 300);
  if (!issue) return NextResponse.json({ error: "Say what needs fixing" }, { status: 400 });
  const page = cleanPage(body.page);
  if (page === false) return NextResponse.json({ error: "The page must be a full web address (https://…)" }, { status: 400 });
  const fix = String(body.fix ?? "").trim().slice(0, 1000) || null;
  return NextResponse.json(await prisma.marketingSeoTask.create({ data: { brandId, issue, fix, page, source: "manual", createdById: m.userId } }), { status: 201 });
}
