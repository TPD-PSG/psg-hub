// Stock counts in a rentals space (3 Dec 2026). GET lists them (open first); POST starts one:
// { scope: "all" | "site" | "location" | "category", siteId?, locationId?, category?, note? }.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad, text } from "@/lib/rentalAccess";
import { COUNT_SCOPES, countTitle, isRentalsLead, type CountScope } from "@/lib/rentalStock";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const rows = await prisma.rentalCount.findMany({
    where: { entityId: s.space.id }, orderBy: { createdAt: "desc" }, take: 100,
    include: { site: { select: { name: true } }, location: { select: { name: true, site: { select: { name: true } } } }, startedBy: { select: { name: true } }, closedBy: { select: { name: true } }, _count: { select: { scans: true } } },
  });
  const counts = rows.map(c => {
    let missing: number | null = null, lost: number | null = null;
    try { if (c.result) { const r = JSON.parse(c.result) as { missing: { decision: string }[] }; missing = r.missing.length; lost = r.missing.filter(m => m.decision === "lost").length; } } catch { /* old or bad */ }
    return { id: c.id, title: countTitle(c), scope: c.scope, status: c.status, note: c.note, scanned: c._count.scans, startedBy: c.startedBy?.name ?? null, closedBy: c.closedBy?.name ?? null, createdAt: c.createdAt, closedAt: c.closedAt, missing, lost };
  }).sort((a, b) => Number(["closed", "cancelled"].includes(a.status)) - Number(["closed", "cancelled"].includes(b.status)));
  const categories = (await prisma.rentalProduct.findMany({ where: { entityId: s.space.id, archived: false }, distinct: ["category"], select: { category: true } })).map(p => p.category).filter(Boolean).sort() as string[];
  // Leads: the company's people ticked as managers (admins tick them here or on a workshop's calendar)
  const team = await prisma.user.findMany({ where: { homeEntityId: s.space.id, deactivatedAt: null }, select: { id: true, name: true, workshopManager: true }, orderBy: { name: "asc" } });
  return NextResponse.json({ counts, categories, isLead: await isRentalsLead(s.user.userId, s.user.role, s.space.id), isAdmin: s.user.role === "admin",
    team: team.map(t => ({ id: t.id, name: t.name ?? "Someone", lead: t.workshopManager })) });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const scope = b.scope as CountScope;
  if (!COUNT_SCOPES.includes(scope)) return bad("Count everything, a site, a place or a category");
  const data: { entityId: number; scope: string; siteId?: number; locationId?: number; category?: string | null; note: string | null; startedById: number } = { entityId: s.space.id, scope, note: text(b.note, 300), startedById: s.user.userId };
  if (scope === "site") {
    const site = await prisma.rentalSite.findFirst({ where: { id: Number(b.siteId) || 0, entityId: s.space.id, archived: false } });
    if (!site) return bad("Pick a site to count");
    data.siteId = site.id;
  }
  if (scope === "location") {
    const l = await prisma.rentalLocation.findFirst({ where: { id: Number(b.locationId) || 0, archived: false, site: { entityId: s.space.id } } });
    if (!l) return bad("Pick a place to count");
    data.locationId = l.id; data.siteId = l.siteId;
  }
  if (scope === "category") {
    const c = text(b.category, 40);
    if (!c) return bad("Pick a category to count");
    if (!(await prisma.rentalProduct.count({ where: { entityId: s.space.id, category: c } }))) return bad("No kit has that category");
    data.category = c;
  }
  const c = await prisma.rentalCount.create({ data });
  return NextResponse.json({ id: c.id }, { status: 201 });
}
