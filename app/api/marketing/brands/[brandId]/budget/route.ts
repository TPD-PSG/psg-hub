// A brand's ad spend cap for one month (admins). PUT { month: "YYYY-MM", cap } — a blank cap removes it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ADMIN_ONLY, marketingUser } from "@/lib/marketing";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ brandId: string }> }) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return ADMIN_ONLY();
  const brandId = Number((await params).brandId);
  if (!Number.isInteger(brandId) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({})) as { month?: unknown; cap?: unknown };
  const month = typeof body.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(body.month) ? body.month : null;
  if (!month) return NextResponse.json({ error: "Pick a month" }, { status: 400 });
  if (body.cap === null || body.cap === "" || body.cap === undefined) {
    await prisma.marketingAdBudget.deleteMany({ where: { brandId, month } });
    return NextResponse.json({ ok: true, cap: null });
  }
  const cap = Number(body.cap);
  if (!Number.isFinite(cap) || cap < 0 || cap > 1_000_000) return NextResponse.json({ error: "The cap must be a sum of money" }, { status: 400 });
  const rounded = Math.round(cap * 100) / 100;
  await prisma.marketingAdBudget.upsert({ where: { brandId_month: { brandId, month } }, create: { brandId, month, cap: rounded }, update: { cap: rounded } });
  return NextResponse.json({ ok: true, cap: rounded });
}
