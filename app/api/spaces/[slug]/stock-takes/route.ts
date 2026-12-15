// Stock takes for a workshop (8 Dec 2026): the list, and starting one (everything or one section).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInSpace } from "@/lib/spaceAccess";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { groupBySection } from "@/lib/stockSections";
import { startTake, TAKE_SELECT } from "@/lib/stockTake";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInSpace((await params).slug, { materials: true });
  if ("error" in s) return s.error;
  const [takes, items, canApprove] = await Promise.all([
    prisma.stockTake.findMany({ where: { entityId: s.space.id }, select: TAKE_SELECT, orderBy: { number: "desc" }, take: 50 }),
    prisma.stockItem.findMany({ where: { entityId: s.space.id, archived: false }, select: { name: true, section: true } }),
    isWorkshopManager(s.user.userId, s.user.role, s.space.id),
  ]);
  return NextResponse.json({ space: s.space, takes, sections: groupBySection(items).map(g => ({ section: g.section, items: g.items.length })), items: items.length, canApprove });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInSpace((await params).slug, { materials: true });
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const section = typeof b.section === "string" && b.section.trim() ? b.section.trim().slice(0, 40) : null;
  const r = await startTake(s.space.id, section, s.user.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(r.take, { status: 201 });
}
