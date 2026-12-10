// Replacing TeamTrack, stage 4b part 3 (7 Dec 2026): the crew self-bill run, for Finance. GET
// ?payDay=YYYY-MM-DD&entityId= previews everyone's self-bill for that pay day (the next pay days are
// listed to pick from); POST {payDay, entityId, crewIds?} makes them (madeNow: the ones just made): approved purchase invoices that
// then go on a payment run as usual. entityId is the company that pays for work with no company on
// its booking. Admins and Finance (not view-only) only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { selfBillUser } from "@/lib/crewSelfBill";
import { findPayDay, madeFor, makeSelfBills, preview } from "@/lib/selfBills";
import { isoDay, nextPayDays } from "@/lib/crewCore";
import { payRules } from "@/lib/crewPay";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";

async function who() {
  const u = await selfBillUser();
  if ("error" in u) return u;
  if (!u.canEdit) return { error: NextResponse.json({ error: "Self-bill runs are for admins and Finance" }, { status: 403 }) };
  return u;
}
const entityOf = async (raw: unknown) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 && (await prisma.entity.findUnique({ where: { id }, select: { id: true } })) ? id : null;
};

export async function GET(req: Request) {
  const u = await who();
  if ("error" in u) return u.error;
  const q = new URL(req.url).searchParams;
  const today = londonToday();
  const rules = await payRules();
  const back = new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 10);
  const payDays = [...nextPayDays(back, 3, rules).filter(p => p.payDay < today), ...nextPayDays(today, 3, rules)];
  const entities = await prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, spaceKind: true } });
  const pick = isoDay(q.get("payDay")) ?? payDays.find(p => p.payDay >= today)?.payDay ?? null;
  const pd = pick ? await findPayDay(pick) : null;
  if (!pd) return NextResponse.json({ error: "That isn't a crew pay day" }, { status: 400 });
  const entityId = (await entityOf(q.get("entityId"))) ?? entities.find(e => e.spaceKind === "rentals")?.id ?? entities[0]?.id ?? null;
  return NextResponse.json({ payDays, entities: entities.map(e => ({ id: e.id, name: e.name })), entityId, made: await madeFor(pd.payDay), ...(await preview(pd, entityId)) });
}

export async function POST(req: Request) {
  const u = await who();
  if ("error" in u) return u.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const payDay = isoDay(b.payDay);
  const pd = payDay ? await findPayDay(payDay) : null;
  if (!pd) return NextResponse.json({ error: "Pick a crew pay day" }, { status: 400 });
  const entityId = await entityOf(b.entityId);
  if (!entityId) return NextResponse.json({ error: "Pick the company that pays for work with no company on its booking" }, { status: 400 });
  const crewIds = Array.isArray(b.crewIds) ? b.crewIds.map(Number).filter(n => Number.isInteger(n) && n > 0) : undefined;
  const r = await makeSelfBills(pd, u.userId, entityId, crewIds);
  return NextResponse.json({ madeNow: r.made, madeTotal: r.total, made: await madeFor(pd.payDay), ...(await preview(pd, entityId)) }, { status: 201 });
}
