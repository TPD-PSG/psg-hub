// Finance › App revenue (13 Dec 2026): each PSG app's billed, paid and owed by month for the last six months, and
// its monthly recurring, from the same Apps feed as the Apps space (lib/appsFeed.ts). Read-only. Anyone with
// Finance (view only too), read fresh from the database; no Apps tick needed for this summary.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { financeLevel } from "@/lib/permissions";
import { appsOverview } from "@/lib/appsFeed";
import { revenueReport } from "@/lib/appsRevenueCore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = Number((await auth())?.user?.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = await prisma.user.findUnique({ where: { id }, select: { role: true, permissions: true, deactivatedAt: true } });
  if (!u || u.deactivatedAt || !financeLevel(u.role, u.permissions)) return NextResponse.json({ error: "You need the Finance section for this" }, { status: 403 });
  const fresh = new URL(req.url).searchParams.get("fresh") === "1";
  const o = await appsOverview({ fresh });
  return NextResponse.json(revenueReport(o.apps), { headers: { "cache-control": "no-store" } });
}
