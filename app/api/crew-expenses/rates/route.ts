// The two crew expense rates (stage 2, 6 Dec 2026): pence a mile and the recharge %. Admins change them.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { expenseRates, RATE_KEYS } from "@/lib/crewExpenses";

export async function PUT(req: Request) {
  const u = (await auth())?.user as { role?: string } | undefined;
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (u.role !== "admin") return NextResponse.json({ error: "Only admins can change the rates" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const mile = Number(b.mileRate), pct = Number(b.rechargePct);
  if (!Number.isFinite(mile) || mile <= 0 || mile > 5) return NextResponse.json({ error: "The mileage rate is in pounds a mile, e.g. 0.55" }, { status: 400 });
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return NextResponse.json({ error: "The recharge is 0 to 100%" }, { status: 400 });
  for (const [key, v] of [[RATE_KEYS.mile, mile], [RATE_KEYS.recharge, pct]] as const) {
    await prisma.setting.upsert({ where: { key }, update: { value: String(Math.round(v * 1000) / 1000) }, create: { key, value: String(Math.round(v * 1000) / 1000) } });
  }
  return NextResponse.json(await expenseRates());
}
