// The marketing bot's rules (one row). GET for everyone with Marketing; PUT for admins.
// "Nothing posts without approval" and "only cleared images" are fixed in code, not settings.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ADMIN_ONLY, marketingUser } from "@/lib/marketing";

export const dynamic = "force-dynamic";
const KEYS = ["creditDesigner", "pauseMissedAds", "stopAtCap", "emailBatch"] as const;

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const s = await prisma.marketingSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  return NextResponse.json(s);
}

export async function PUT(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return ADMIN_ONLY();
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const data: Partial<Record<(typeof KEYS)[number], boolean>> = {};
  for (const k of KEYS) if (typeof body[k] === "boolean") data[k] = body[k] as boolean;
  // Who gets the weekly summary and monthly report (stage 2a): staff only
  let reportUserIds: string | undefined;
  if (Array.isArray(body.reportUserIds)) {
    const ids = [...new Set((body.reportUserIds as unknown[]).map(Number).filter(Number.isInteger))];
    const ok = await prisma.user.count({ where: { id: { in: ids }, role: { in: ["admin", "member"] } } });
    if (ok !== ids.length) return NextResponse.json({ error: "Reports can only go to PSG staff" }, { status: 400 });
    reportUserIds = JSON.stringify(ids);
  }
  const all = { ...data, ...(reportUserIds !== undefined ? { reportUserIds } : {}) };
  const s = await prisma.marketingSettings.upsert({ where: { id: 1 }, create: { id: 1, ...all }, update: all });
  return NextResponse.json(s);
}
