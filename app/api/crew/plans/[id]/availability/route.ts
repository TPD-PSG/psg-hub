// Availability checks from a crew booking (8 Dec 2026, Toby): ask several people who do a role if
// they're free on its days, before anyone's picked. GET who's been asked for a role and what they
// said; POST ask (again). Asking again clears their last answer. Crew directory people only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { readPlan } from "@/lib/crewPlanCore";
import { findPlan } from "@/lib/crewPicks";
import { askAvailability, availFor } from "@/lib/crewAvail";
import { MAX_ASK } from "@/lib/crewAvailCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const roleId = req.nextUrl.searchParams.get("roleId") ?? "";
  const m = await availFor(p.id, roleId, readPlan(p.content));
  return NextResponse.json({ asks: Object.fromEntries(m) });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "Only the Crew area can ask people" }, { status: 403 });
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (p.status === "cancelled") return NextResponse.json({ error: "This booking is cancelled" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const roleId = typeof b.roleId === "string" ? b.roleId : "";
  const ids = [...new Set(Array.isArray(b.crewIds) ? b.crewIds.map(Number).filter(n => Number.isInteger(n) && n > 0) : [])];
  if (!ids.length) return NextResponse.json({ error: "Tick who to ask" }, { status: 400 });
  if (ids.length > MAX_ASK) return NextResponse.json({ error: `Ask up to ${MAX_ASK} people at a time` }, { status: 400 });
  const known = await prisma.crew.count({ where: { id: { in: ids }, worksFor: { in: ["psg", "both"] } } });
  if (known !== ids.length) return NextResponse.json({ error: "Only people in the crew directory can be asked" }, { status: 400 });
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
  const r = await askAvailability(p, roleId, ids, note, u.userId || null);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ asked: r.asked, asks: Object.fromEntries(await availFor(p.id, roleId, readPlan(p.content))) });
}
