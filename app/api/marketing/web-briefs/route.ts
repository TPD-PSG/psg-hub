// Marketing › Website briefs (stage 2c, 6 Dec 2026). GET: the briefs this person can see, each with
// the text the "Copy for Claude Code" button copies; waiting ones first, then the last 30 done.
// POST { brandId, kind, title, details, page? } types one in; POST { seoTaskId } turns an SEO to-do
// into a brief, which only the brand's approvers can do (that's the approval).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, brandWhere, marketingUser, seesBrand } from "@/lib/marketing";
import { briefFromSeo, siteFromSearch, WEB_BRIEF_KINDS } from "@/lib/marketingWebBriefCore";
import { cleanPage } from "@/lib/marketingSeoCore";
import { textFor } from "@/lib/marketingWebBriefs";

export const dynamic = "force-dynamic";

const SELECT = { id: true, kind: true, title: true, page: true, sourceType: true, sourceId: true, status: true, copiedAt: true, liveUrl: true, doneAt: true, createdAt: true, brand: { select: { id: true, name: true, color: true } } } as const;

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const where = { brand: brandWhere(m) };
  const [open, done, brands] = await Promise.all([
    prisma.marketingWebBrief.findMany({ where: { ...where, status: { in: ["ready", "copied"] } }, orderBy: { createdAt: "asc" }, select: SELECT }),
    prisma.marketingWebBrief.findMany({ where: { ...where, status: { in: ["live", "dismissed"] } }, orderBy: { doneAt: "desc" }, take: 30, select: SELECT }),
    prisma.marketingBrand.findMany({ where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, website: true, searchSite: true } }),
  ]);
  const withText = await Promise.all(open.map(async b => ({ ...b, text: await textFor(b.id) })));
  return NextResponse.json({
    admin: m.admin,
    open: withText,
    done,
    brands: brands.map(b => ({ id: b.id, name: b.name, website: b.website, guessed: b.website ? null : siteFromSearch(b.searchSite) })),
  });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;

  if (body.seoTaskId !== undefined) {
    const t = await prisma.marketingSeoTask.findUnique({ where: { id: Number(body.seoTaskId) || 0 }, select: { id: true, brandId: true, issue: true, fix: true, page: true, keyword: true, status: true } });
    if (!t || !(await seesBrand(m, t.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!(await approvesBrand(m, t.brandId))) return NextResponse.json({ error: "Only this brand's approvers can send SEO fixes to the website" }, { status: 403 });
    if (t.status !== "open") return NextResponse.json({ error: "This to-do isn't open any more" }, { status: 409 });
    try {
      const w = await prisma.marketingWebBrief.create({ data: { ...briefFromSeo(t), brandId: t.brandId, sourceType: "seo_task", sourceId: t.id, createdById: m.userId }, select: SELECT });
      return NextResponse.json(w, { status: 201 });
    } catch {
      return NextResponse.json({ error: "This to-do already has a website brief" }, { status: 409 });
    }
  }

  const brandId = Number(body.brandId) || 0;
  if (!(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.count({ where: { id: brandId } }))) return NextResponse.json({ error: "Brand not found" }, { status: 404 });
  const kind = String(body.kind ?? "");
  if (!WEB_BRIEF_KINDS.some(k => k.key === kind)) return NextResponse.json({ error: "Blog, SEO fix or page change?" }, { status: 400 });
  const title = String(body.title ?? "").trim().slice(0, 200);
  const details = String(body.details ?? "").trim().slice(0, 20000);
  if (!title || !details) return NextResponse.json({ error: "Give it a title and say what's needed" }, { status: 400 });
  const page = cleanPage(body.page);
  if (page === false) return NextResponse.json({ error: "The page must be a full web address (https://…)" }, { status: 400 });
  return NextResponse.json(await prisma.marketingWebBrief.create({ data: { brandId, kind, title, details, page, createdById: m.userId }, select: SELECT }), { status: 201 });
}
