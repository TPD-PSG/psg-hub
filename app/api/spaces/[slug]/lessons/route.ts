// Every build's recap in a workshop space, newest first, for the Lessons page (staff only).
// ?q= searches the text, the fix and the build; ?kind= keeps one kind.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { spaceBySlug, canSeeSpace } from "@/lib/spaces";
import { LESSON_KINDS } from "@/lib/buildLessons";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = u.role ?? "member";
  const space = await spaceBySlug((await params).slug).catch(() => null);
  if (!space) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ((role !== "admin" && role !== "member") || !(await canSeeSpace({ id: Number(u.id), role }, space.id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const kind = LESSON_KINDS.find(k => k === url.searchParams.get("kind"));
  const rows = await prisma.buildLesson.findMany({
    where: {
      job: { entityId: space.id }, ...(kind ? { kind } : {}),
      ...(q ? { OR: [{ text: { contains: q } }, { fix: { contains: q } }, { job: { title: { contains: q } } }, { job: { number: { contains: q } } }] } : {}),
    },
    orderBy: { createdAt: "desc" }, take: 300,
    include: { author: { select: { name: true } }, job: { select: { id: true, number: true, title: true } } },
  });
  return NextResponse.json(rows.map(r => ({ id: r.id, kind: r.kind, text: r.text, fix: r.fix, author: r.author?.name ?? null, createdAt: r.createdAt, job: r.job })));
}
