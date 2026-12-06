// A production's Marketing sign-off (6 Dec 2026). GET ?productionId= says whether it's ticked and how
// many photos wait; POST { productionId, signedOff } ticks or unticks it (its photos follow).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, productionWhere } from "@/lib/marketing";
import { setSignOff } from "@/lib/marketingAssets";

export const dynamic = "force-dynamic";

async function load(m: Exclude<Awaited<ReturnType<typeof marketingUser>>, { error: unknown }>, id: number) {
  return Number.isInteger(id) && id > 0 ? prisma.production.findFirst({
    where: { id, ...productionWhere(m) },
    select: {
      id: true, name: true, marketingSignedOffAt: true, marketingSignedOffBy: { select: { name: true } },
      _count: { select: { marketingAssets: true } },
      marketingRightsRequests: { where: { outcome: "waiting" }, orderBy: { lastSentAt: "desc" }, take: 1, select: { toEmail: true, lastSentAt: true } },
    },
  }) : null;
}

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const p = await load(m, Number(req.nextUrl.searchParams.get("productionId")));
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const waiting = await prisma.marketingAsset.count({ where: { productionId: p.id, rights: "awaiting_client" } });
  return NextResponse.json({ signedOffAt: p.marketingSignedOffAt, by: p.marketingSignedOffBy?.name ?? null, assets: p._count.marketingAssets, waiting, request: p.marketingRightsRequests[0] ?? null });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({})) as { productionId?: unknown; signedOff?: unknown };
  const p = await load(m, Number(b.productionId));
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (typeof b.signedOff !== "boolean") return NextResponse.json({ error: "Say whether it's signed off" }, { status: 400 });
  await setSignOff(p.id, b.signedOff, m.userId);
  return NextResponse.json({ ok: true });
}
