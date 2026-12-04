// The Hub's leave settings (resource planning, Dec 2026), admins only: the month the leave year starts
// and the allowance for anyone without their own.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { DEFAULT_ALLOWANCE_KEY, YEAR_START_KEY, leaveSettings } from "@/lib/leaveServer";

export async function PUT(req: Request) {
  const s = await requireStaff();
  if ("error" in s) return s.error;
  if (s.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const put = (key: string, value: string) => prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  if (b.yearStart !== undefined) {
    const m = Number(b.yearStart);
    if (!Number.isInteger(m) || m < 1 || m > 12) return NextResponse.json({ error: "The leave year starts in a month, 1 to 12" }, { status: 400 });
    await put(YEAR_START_KEY, String(m));
  }
  if (b.defaultAllowance !== undefined) {
    const a = Number(b.defaultAllowance);
    if (!isFinite(a) || a < 0 || a > 100 || (a * 2) % 1 !== 0) return NextResponse.json({ error: "The allowance is whole or half days, up to 100" }, { status: 400 });
    await put(DEFAULT_ALLOWANCE_KEY, String(a));
  }
  return NextResponse.json(await leaveSettings());
}
