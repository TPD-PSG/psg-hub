// Marketing brands (6 Dec 2026): GET the brands this person can see, with channels, approvers and
// this month's ad cap; POST adds a brand (admins).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ADMIN_ONLY, brandWhere, marketingUser, sharedChannels, ukMonth } from "@/lib/marketing";
import { brandData } from "@/lib/marketingBrands";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const month = ukMonth();
  const brands = await prisma.marketingBrand.findMany({
    where: brandWhere(m),
    orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
    include: {
      entity: { select: { id: true, name: true } },
      channels: { orderBy: { id: "asc" }, select: { id: true, platform: true, accountName: true, status: true, tokenExpiresAt: true, accountId: true, lastError: true } },
      approvers: { select: { user: { select: { id: true, name: true } } } },
      budgets: { where: { month }, select: { month: true, cap: true } },
      accountsFrom: { select: { id: true, name: true, channels: { select: { platform: true, accountName: true, status: true, tokenExpiresAt: true, lastError: true } } } },
    },
  });
  return NextResponse.json({ month, brands: brands.map(b => ({ ...b, channels: sharedChannels(b), accountsFrom: b.accountsFrom ? { id: b.accountsFrom.id, name: b.accountsFrom.name } : null, approvers: b.approvers.map(a => a.user), cap: b.budgets[0]?.cap ?? null, budgets: undefined })) });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return ADMIN_ONLY();
  const d = await brandData(await req.json().catch(() => ({})), true);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  const last = await prisma.marketingBrand.aggregate({ _max: { sortOrder: true } });
  const b = await prisma.marketingBrand.create({
    data: {
      ...d.fields, name: d.fields.name!, sortOrder: (last._max.sortOrder ?? 0) + 1,
    },
  });
  if (d.channels.length) await prisma.marketingChannel.createMany({ data: d.channels.map(platform => ({ brandId: b.id, platform })) });
  if (d.approverIds.length) await prisma.marketingBrandApprover.createMany({ data: d.approverIds.map(userId => ({ brandId: b.id, userId })) });
  return NextResponse.json(b, { status: 201 });
}
