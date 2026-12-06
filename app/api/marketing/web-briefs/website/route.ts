// A brand's website address (stage 2c), used in its briefs: PUT { brandId, website } (admins).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ADMIN_ONLY, marketingUser } from "@/lib/marketing";
import { cleanWebsite } from "@/lib/marketingWebBriefCore";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return ADMIN_ONLY();
  const body = await req.json().catch(() => ({})) as { brandId?: unknown; website?: unknown };
  const brandId = Number(body.brandId) || 0;
  if (!(await prisma.marketingBrand.count({ where: { id: brandId } }))) return NextResponse.json({ error: "Brand not found" }, { status: 404 });
  const website = cleanWebsite(body.website);
  if (website === false) return NextResponse.json({ error: "That isn't a website address" }, { status: 400 });
  await prisma.marketingBrand.update({ where: { id: brandId }, data: { website } });
  return NextResponse.json({ website });
}
