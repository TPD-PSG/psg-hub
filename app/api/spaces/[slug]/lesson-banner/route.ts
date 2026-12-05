// The lessons banner (end of build recap): GET gives the pages this person shows it on and a
// shuffled handful of lessons; PUT { pages } saves their choice for this space.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { spaceBySlug, canSeeSpace } from "@/lib/spaces";
import { BANNER_PAGES, bannerPagesFrom } from "@/lib/buildLessons";

export const dynamic = "force-dynamic";

async function who(slug: string) {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const space = await spaceBySlug(slug).catch(() => null);
  if (!space || space.kind === "rentals") return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  // Lessons are for the workshop's own staff, as the Lessons page is (round 4 audit)
  if (u.role !== "admin" && u.role !== "member") return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  if (!(await canSeeSpace({ id: Number(u.id), role: u.role ?? "member" }, space.id))) return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const user = await prisma.user.findUnique({ where: { id: Number(u.id) }, select: { id: true, preferences: true } });
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { space, user, prefs: safeJson<Record<string, unknown>>(user.preferences, {}) };
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const w = await who(slug);
  if ("error" in w) return w.error;
  const pages = bannerPagesFrom(w.prefs, slug);
  if (!pages.length) return NextResponse.json({ pages, lessons: [] });
  const rows = await prisma.buildLesson.findMany({ where: { kind: "lesson", job: { entityId: w.space.id } }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, text: true, job: { select: { title: true } } } });
  // A random handful each time the page opens
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return NextResponse.json({ pages, lessons: rows.slice(0, 8).map(r => ({ id: r.id, text: r.text, job: r.job.title })) });
}

export async function PUT(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const w = await who(slug);
  if ("error" in w) return w.error;
  const body = await req.json().catch(() => ({}));
  const want = Array.isArray(body?.pages) ? body.pages : [];
  const pages = BANNER_PAGES.map(p => p.key).filter(k => want.includes(k));
  const all = w.prefs.lessonBanner && typeof w.prefs.lessonBanner === "object" ? { ...(w.prefs.lessonBanner as Record<string, unknown>) } : {};
  if (pages.length) all[slug] = pages; else delete all[slug];
  // Read fresh just before writing so a preference saved elsewhere meanwhile isn't lost
  const fresh = safeJson<Record<string, unknown>>((await prisma.user.findUnique({ where: { id: w.user.id }, select: { preferences: true } }))?.preferences ?? null, {});
  await prisma.user.update({ where: { id: w.user.id }, data: { preferences: JSON.stringify({ ...fresh, lessonBanner: all }) } });
  return NextResponse.json({ pages });
}
