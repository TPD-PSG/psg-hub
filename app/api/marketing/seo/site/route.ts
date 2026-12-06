// Which Search Console property is a brand's website (stage 2b, admins). PUT { brandId, site } with
// site one of the connected account's properties, or null to stop tracking.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { cleanSite } from "@/lib/marketingSeoCore";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins choose a brand's site" }, { status: 403 });
  const body = await req.json().catch(() => ({})) as { brandId?: unknown; site?: unknown };
  const brand = await prisma.marketingBrand.findUnique({ where: { id: Number(body.brandId) || 0 }, select: { id: true } });
  if (!brand) return NextResponse.json({ error: "Brand not found" }, { status: 404 });
  let site: string | null = null;
  if (body.site != null && body.site !== "") {
    site = cleanSite(body.site);
    if (!site) return NextResponse.json({ error: "That isn't a Search Console property (e.g. sc-domain:production-solutions.group)" }, { status: 400 });
    const g = await prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { sites: true } });
    const known = g?.sites ? (JSON.parse(g.sites) as string[]) : [];
    if (known.length && !known.includes(site)) return NextResponse.json({ error: "The connected Google account can't see that site" }, { status: 400 });
  }
  await prisma.marketingBrand.update({ where: { id: brand.id }, data: { searchSite: site } });
  return NextResponse.json({ ok: true, site });
}
