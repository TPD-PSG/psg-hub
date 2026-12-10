// Replacing TeamTrack, switch-over (7 Dec 2026): one pay run checked side by side, by hand. GET
// ?payDay= shows the Hub's pay run for that crew pay day (the next one if not given), person by person,
// with the ticks; PUT { payDay, key, ok, note } ticks one as matching TeamTrack (ok) or different (with
// a note); { clear: true } takes the tick off. Pay is shown, so admins and Finance only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { selfBillUser } from "@/lib/crewSelfBill";
import { findPayDay } from "@/lib/selfBills";
import { isoDay, nextPayDays } from "@/lib/crewCore";
import { payRules } from "@/lib/crewPay";
import { comparison, tickRow } from "@/lib/teamtrackSwitchover";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";

async function who() {
  const u = await selfBillUser();
  if ("error" in u) return u;
  if (!u.canSeeBills) return { error: NextResponse.json({ error: "The pay run comparison is for admins and Finance" }, { status: 403 }) };
  return u;
}
const fallbackEntity = async () => {
  const es = await prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, spaceKind: true } });
  return es.find(e => e.spaceKind === "rentals")?.id ?? es[0]?.id ?? null;
};

export async function GET(req: NextRequest) {
  const u = await who();
  if ("error" in u) return u.error;
  const today = londonToday();
  const rules = await payRules();
  const back = new Date(Date.now() - 45 * 86_400_000).toISOString().slice(0, 10);
  const payDays = [...nextPayDays(back, 4, rules).filter(p => p.payDay < today), ...nextPayDays(today, 2, rules)];
  const pick = isoDay(req.nextUrl.searchParams.get("payDay")) ?? payDays.find(p => p.payDay >= today)?.payDay ?? null;
  const pd = pick ? await findPayDay(pick) : null;
  if (!pd) return NextResponse.json({ error: "That isn't a crew pay day" }, { status: 400 });
  return NextResponse.json({ payDays, ...(await comparison(pd, await fallbackEntity())) });
}

export async function PUT(req: NextRequest) {
  const u = await who();
  if ("error" in u) return u.error;
  const b = await req.json().catch(() => ({}));
  const pd = isoDay(b.payDay) ? await findPayDay(b.payDay) : null;
  if (!pd) return NextResponse.json({ error: "That isn't a crew pay day" }, { status: 400 });
  if (typeof b.key !== "string" || !/^[pb]\d{1,9}$/.test(b.key)) return NextResponse.json({ error: "Pick a person" }, { status: 400 });
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 300) : null;
  if (b.clear === true) await tickRow(pd.payDay, b.key, null, u.userId);
  else {
    if (typeof b.ok !== "boolean") return NextResponse.json({ error: "Say whether it matches TeamTrack" }, { status: 400 });
    if (!b.ok && !note) return NextResponse.json({ error: "Say what's different" }, { status: 400 });
    await tickRow(pd.payDay, b.key, { ok: b.ok, note }, u.userId);
  }
  return NextResponse.json(await comparison(pd, await fallbackEntity()));
}
