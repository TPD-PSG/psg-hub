// Marketing › SEO (stage 2b, 6 Dec 2026): everything the SEO tab shows. Each brand this person can
// see, with its Search Console site, tracked keywords (last 8 weeks) and open to-dos; and whether
// Google is connected (admins see the site list to choose from).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser } from "@/lib/marketing";
import { googleReady } from "@/lib/marketingSeo";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const [g, brands] = await Promise.all([
    prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { refreshEnc: true, connectedAt: true, lastRunAt: true, lastError: true, sites: true } }),
    prisma.marketingBrand.findMany({
      where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true, name: true, color: true, searchSite: true,
        keywords: { orderBy: { term: "asc" }, select: { id: true, term: true, targetPage: true, weeks: { orderBy: { week: "desc" }, take: 8, select: { week: true, position: true, clicks: true, impressions: true, page: true } } } },
        seoTasks: { where: { status: "open" }, orderBy: { createdAt: "desc" }, select: { id: true, page: true, keyword: true, issue: true, fix: true, source: true, createdAt: true } },
      },
    }),
  ]);
  // Which open to-dos already have a website brief (stage 2c)
  const taskIds = brands.flatMap(b => b.seoTasks.map(t => t.id));
  const briefed = new Set(taskIds.length ? (await prisma.marketingWebBrief.findMany({ where: { sourceType: "seo_task", sourceId: { in: taskIds } }, select: { sourceId: true } })).map(w => w.sourceId) : []);
  return NextResponse.json({
    admin: m.admin,
    google: { ready: googleReady(), connected: !!g?.refreshEnc, connectedAt: g?.connectedAt ?? null, lastRunAt: g?.lastRunAt ?? null, lastError: g?.lastError ?? null, sites: m.admin && g?.sites ? JSON.parse(g.sites) : [] },
    brands: brands.map(b => ({ ...b, seoTasks: b.seoTasks.map(t => ({ ...t, briefed: briefed.has(t.id) })) })),
  });
}
