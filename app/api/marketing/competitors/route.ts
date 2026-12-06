// Marketing › Competitors, PR & bids: competitor watch (stage 3d-1). GET: the competitors, each with
// its latest news, and the last 8 weekly summaries. POST: add a competitor.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { competitorInput } from "@/lib/marketingCompetitorCore";
import { COMPETITOR_SELECT } from "@/lib/marketingCompetitors";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const competitors = await prisma.marketingCompetitor.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { ...COMPETITOR_SELECT, news: { orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: 8, select: { id: true, title: true, link: true, source: true, publishedAt: true } } } });
  const weeks = await prisma.marketingCompetitorWeek.findMany({ orderBy: { weekStart: "desc" }, take: 8 });
  const read = (s: string | null) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
  return NextResponse.json({
    admin: m.admin, aiReady: !!process.env.ANTHROPIC_API_KEY,
    competitors: competitors.map(c => ({ ...c, pages: read(c.pages) ?? [] })),
    weeks: weeks.map(w => ({ weekStart: w.weekStart, builtAt: w.builtAt, error: w.error, summary: read(w.summary), facts: read(w.facts) ?? [] })),
  });
}

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const r = competitorInput(await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (await prisma.marketingCompetitor.findFirst({ where: { name: r.name }, select: { id: true } })) return NextResponse.json({ error: `${r.name} is already on the list` }, { status: 409 });
  const c = await prisma.marketingCompetitor.create({ data: { ...r, pages: JSON.stringify(r.pages), createdById: m.userId }, select: COMPETITOR_SELECT });
  return NextResponse.json({ ...c, pages: r.pages }, { status: 201 });
}
