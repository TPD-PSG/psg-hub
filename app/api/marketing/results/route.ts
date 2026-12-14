// Marketing › Reports: content mix and results by post (14 Dec 2026). GET ?from=YYYY-MM&to=YYYY-MM
// (&brandId=): the mix of everything going out or gone out in those months, and each posted post's
// figures by post, platform, show and month. POST { postId, contentType? , reach?, engagement?, clicks? }
// sets what a post is about or types its figures in (blog, email, Google, or a figure a platform won't give).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, postWhere, seesBrand } from "@/lib/marketing";
import { channelLabel } from "@/lib/marketingCore";
import { CONTENT_TYPES, contentTypeOf, groupBy, isContentType, mixOf, rate, readFigures, type ResultPost } from "@/lib/marketingResultsCore";

export const dynamic = "force-dynamic";

const ukMonthOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit" }).format(d).slice(0, 7);
const monthStart = (ym: string) => new Date(`${ym}-01T00:00:00Z`);
const nextMonth = (ym: string) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; };
const monthLabel = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const goodYm = (v: string | null) => (v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null);

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const sp = req.nextUrl.searchParams;
  const now = ukMonthOf(new Date());
  const to = goodYm(sp.get("to")) ?? now;
  let from = goodYm(sp.get("from"));
  if (!from) { const [y, mo] = to.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 3, 1)); from = d.toISOString().slice(0, 7); }
  if (from > to) return NextResponse.json({ error: "The start month is after the end month" }, { status: 400 });
  const brandId = Number(sp.get("brandId")) || null;
  if (brandId && !(await seesBrand(m, brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const start = monthStart(from), end = monthStart(nextMonth(to));
  const posts = await prisma.marketingPost.findMany({
    where: {
      ...postWhere(m), ...(brandId ? { brandId } : {}), status: { notIn: ["cancelled", "draft", "sent_back"] },
      OR: [{ publishedAt: { gte: start, lt: end } }, { publishedAt: null, scheduledAt: { gte: start, lt: end } }],
    },
    select: { id: true, title: true, channel: true, status: true, scheduledAt: true, publishedAt: true, contentType: true, sourceType: true, tags: true, postedUrl: true, productionId: true, production: { select: { name: true } }, brand: { select: { name: true } }, stat: { select: { reach: true, engagement: true, clicks: true, byHand: true, pulledAt: true, lastError: true } } },
    orderBy: [{ publishedAt: "desc" }, { scheduledAt: "desc" }], take: 2000,
  });
  const typed = posts.map(p => ({ ...p, type: contentTypeOf(p), posted: p.status === "posted" }));
  const mix = mixOf(typed);
  const posted = typed.filter(p => p.posted);
  const results: ResultPost[] = posted.map(p => ({
    id: p.id, title: p.title, channel: p.channel, show: p.production?.name ?? null, showId: p.productionId, month: ukMonthOf(p.publishedAt ?? p.scheduledAt ?? new Date()),
    reach: p.stat?.reach ?? 0, engagement: p.stat?.engagement ?? 0, clicks: p.stat?.clicks ?? 0, hasFigures: !!p.stat && (p.stat.byHand || !!p.stat.pulledAt),
  }));
  return NextResponse.json({
    from, to, types: CONTENT_TYPES,
    mix,
    posts: posted.map(p => {
      const r = results.find(x => x.id === p.id)!;
      return { id: p.id, title: p.title, brand: p.brand?.name ?? null, channel: p.channel, channelLabel: channelLabel(p.channel), show: r.show, showId: r.showId, at: (p.publishedAt ?? p.scheduledAt)?.toISOString() ?? null, url: p.postedUrl,
        type: p.type, typeSet: isContentType(p.contentType), reach: r.reach, engagement: r.engagement, clicks: r.clicks, rate: rate(r.engagement, r.reach), hasFigures: r.hasFigures, byHand: !!p.stat?.byHand, figuresError: p.stat?.lastError ?? null };
    }).sort((a, b) => b.engagement - a.engagement || (a.at && b.at ? (a.at < b.at ? 1 : -1) : 0)),
    planned: typed.filter(p => !p.posted).map(p => ({ id: p.id, title: p.title, channelLabel: channelLabel(p.channel), at: p.scheduledAt?.toISOString() ?? null, type: p.type, typeSet: isContentType(p.contentType) })),
    byPlatform: groupBy(results, p => p.channel ?? "none", k => channelLabel(k === "none" ? null : k)),
    byShow: groupBy(results, p => (p.showId ? String(p.showId) : "none"), k => (k === "none" ? "Not about a show" : results.find(p => String(p.showId) === k)?.show ?? "A show")),
    byMonth: groupBy(results, p => p.month, monthLabel).sort((a, b) => (a.key < b.key ? -1 : 1)),
  });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const post = await prisma.marketingPost.findUnique({ where: { id: Number(b.postId) || 0 }, select: { id: true, brandId: true, status: true } });
  if (!post || !(await seesBrand(m, post.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ("contentType" in b) {
    if (b.contentType !== null && b.contentType !== "" && !isContentType(b.contentType)) return NextResponse.json({ error: "Pick what it's about" }, { status: 400 });
    await prisma.marketingPost.update({ where: { id: post.id }, data: { contentType: isContentType(b.contentType) ? b.contentType : null } });
  }
  if ("reach" in b || "engagement" in b || "clicks" in b) {
    if (post.status !== "posted") return NextResponse.json({ error: "Figures go on a post once it's posted" }, { status: 400 });
    const f = readFigures(b);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    await prisma.marketingPostStat.upsert({ where: { postId: post.id }, create: { postId: post.id, ...f, byHand: true }, update: { ...f, byHand: true, lastError: null } });
  }
  if (b.figures === "auto") await prisma.marketingPostStat.updateMany({ where: { postId: post.id }, data: { byHand: false } });
  return NextResponse.json({ ok: true });
}
