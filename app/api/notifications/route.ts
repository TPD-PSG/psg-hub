import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { NOTIFY_KINDS } from "@/lib/notifyKinds";
import type { Prisma } from "@prisma/client";

const PAGE = 50;

/** Your notifications. Plain: the latest 50 (the bell). With ?page=1 (My notifications): { items, next },
 *  filtered by ?area=, ?unread=1 and ?q=, older pages with ?before=<id>. */
export async function GET(req: Request) {
  const session = await auth();
  const userId = Number((session?.user as { id?: string } | undefined)?.id);
  if (!userId) return NextResponse.json([]);
  const sp = new URL(req.url).searchParams;
  const where: Prisma.NotificationWhereInput = { userId, hidden: false };
  if (!sp.get("page")) return NextResponse.json(await prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE }));

  const area = sp.get("area");
  if (area === "Other") where.OR = [{ kind: null }, { kind: { notIn: NOTIFY_KINDS.map(k => k.key) } }];
  else if (area) where.kind = { in: NOTIFY_KINDS.filter(k => k.area === area).map(k => k.key) };
  if (sp.get("unread") === "1") where.read = false;
  const q = sp.get("q")?.trim().slice(0, 100);
  if (q) where.AND = [{ OR: [{ title: { contains: q } }, { body: { contains: q } }] }];
  const before = Number(sp.get("before"));
  if (before) where.id = { lt: before };
  const rows = await prisma.notification.findMany({ where, orderBy: { id: "desc" }, take: PAGE + 1 });
  return NextResponse.json({ items: rows.slice(0, PAGE), next: rows.length > PAGE ? rows[PAGE - 1].id : null });
}

export async function PUT() {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) return NextResponse.json({ ok: false });

  await prisma.notification.updateMany({
    where: { userId: Number(userId), read: false },
    data: { read: true },
  });
  return NextResponse.json({ ok: true });
}
