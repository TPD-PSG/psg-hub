// Admin → Terms: every version with how many people have agreed to it; POST { title, body }
// publishes a new version (everyone then agrees to it at their next visit; the admin who publishes
// it has agreed).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

async function admin() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin") return { error: NextResponse.json({ error: "Only admins look after the terms" }, { status: 403 }) };
  return { userId: Number(u.id) };
}

async function view() {
  const [versions, counts, users] = await Promise.all([
    prisma.termsVersion.findMany({ orderBy: { version: "desc" }, select: { id: true, version: true, title: true, body: true, publishedAt: true, publishedById: true } }),
    prisma.termsAcceptance.groupBy({ by: ["version"], where: { user: { deactivatedAt: null } }, _count: { _all: true } }),
    prisma.user.count({ where: { deactivatedAt: null } }),
  ]);
  const names = new Map((await prisma.user.findMany({ where: { id: { in: versions.map(v => v.publishedById).filter((x): x is number => !!x) } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
  return { activeUsers: users, versions: versions.map(v => ({ ...v, publishedBy: v.publishedById ? names.get(v.publishedById) ?? null : null, agreed: counts.find(c => c.version === v.version)?._count._all ?? 0 })) };
}

export async function GET() {
  const a = await admin();
  if ("error" in a) return a.error;
  return NextResponse.json(await view());
}

export async function POST(req: Request) {
  const a = await admin();
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const title = typeof b.title === "string" && b.title.trim() ? b.title.trim().slice(0, 120) : "Terms and conditions";
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 100000) : "";
  if (body.length < 20) return NextResponse.json({ error: "Paste in the terms (at least a sentence or two)" }, { status: 400 });
  const last = await prisma.termsVersion.findFirst({ orderBy: { version: "desc" }, select: { version: true, title: true, body: true } });
  if (last && last.body === body && last.title === title) return NextResponse.json({ error: "Nothing has changed since the current version" }, { status: 409 });
  const version = (last?.version ?? 0) + 1;
  await prisma.termsVersion.create({ data: { version, title, body, publishedById: a.userId } });
  await prisma.termsAcceptance.create({ data: { userId: a.userId, version, via: "published" } });
  return NextResponse.json(await view(), { status: 201 });
}
