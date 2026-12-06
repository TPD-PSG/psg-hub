// Marketing › Campaigns & leads (stage 2e, 6 Dec 2026). GET: leads this person can see, newest first
// (?status=new|added|dismissed|all, default new), with the last 30 days counted by source.
// POST { name, organisation, email, phone, message, brandId, channel, campaignId }: type one in.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser, seesBrand } from "@/lib/marketing";
import { bySource, leadInput, LEAD_STATUSES } from "@/lib/marketingLeadCore";
import { createLead, LEAD_SELECT } from "@/lib/marketingLeads";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const want = req.nextUrl.searchParams.get("status") ?? "new";
  const status = (LEAD_STATUSES as readonly string[]).includes(want) ? want : null;
  // People limited to some companies see only their brands' leads (never a lead with no brand)
  const seen = m.limit === null ? {} : { brand: brandWhere(m) };
  const since = new Date(Date.now() - 30 * 86400e3);
  const [leads, recent, brands, campaigns] = await Promise.all([
    prisma.marketingLead.findMany({ where: { ...seen, ...(status ? { status } : {}) }, orderBy: { createdAt: "desc" }, take: 200, select: LEAD_SELECT }),
    prisma.marketingLead.findMany({ where: { ...seen, createdAt: { gte: since } }, select: { source: true, status: true } }),
    prisma.marketingBrand.findMany({ where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.marketingCampaign.findMany({ where: { endDate: { gte: since.toISOString().slice(0, 10) } }, orderBy: { startDate: "desc" }, take: 50, select: { id: true, name: true } }),
  ]);
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  return NextResponse.json({ leads, bySource: bySource(recent), last30: recent.length, brands, campaigns, canBd: role === "admin" || role === "member" });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({}));
  const r = leadInput(b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const brandId = Number(b.brandId) || null;
  if (brandId ? !(await seesBrand(m, brandId)) : m.limit !== null) return NextResponse.json({ error: "Choose one of your brands" }, { status: 400 });
  const lead = await createLead(r.lead, { source: "manual", brandId, createdById: m.userId });
  return NextResponse.json(lead, { status: 201 });
}
