// Storage, stage 2 (9 Dec 2026): the rate card, discount tiers and storage terms. Staff read; admins change.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageAdmin, storageViewer } from "@/lib/storageServer";
import { bookingError, storageRates } from "@/lib/storageBookingServer";
import { parseRates, RATES_KEY } from "@/lib/storageBookingCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  return NextResponse.json({ rates: await storageRates(), canEdit: v.canEdit });
}

export async function PUT(req: NextRequest) {
  const v = await storageAdmin();
  if ("error" in v) return v.error;
  try {
    const rates = parseRates((await req.json().catch(() => ({}))) as Record<string, unknown>);
    await prisma.setting.upsert({ where: { key: RATES_KEY }, create: { key: RATES_KEY, value: JSON.stringify(rates) }, update: { value: JSON.stringify(rates) } });
    return NextResponse.json({ rates });
  } catch (e) { return bookingError(e); }
}
