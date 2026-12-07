// Replacing TeamTrack, stage 4b part 1 (7 Dec 2026): a crew booking's worked times for the PM. GET the
// table; POST {all: true} confirms every day people have agreed, or {pickId, date, call?, end?, ...}
// confirms one day (with changed times if given). The proxy lets only the Crew area write here.
import { NextRequest, NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { findPlan } from "@/lib/crewPicks";
import { confirmTimes, planTimes } from "@/lib/crewTimes";
import { readWorked } from "@/lib/crewTimesCore";
import { isoDay } from "@/lib/crewCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await planTimes(p.id));
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "You can see crew bookings but not change them" }, { status: 403 });
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  let r;
  if (b.all === true) r = await confirmTimes(p.id, u.userId, { all: true });
  else {
    const pickId = Number(b.pickId), date = isoDay(b.date);
    if (!Number.isInteger(pickId) || !date) return NextResponse.json({ error: "Pick the person and day" }, { status: 400 });
    let worked = null;
    if (b.call != null || b.end != null) {
      const w = readWorked(b);
      if ("error" in w) return NextResponse.json({ error: w.error }, { status: 400 });
      worked = w.data;
    }
    r = await confirmTimes(p.id, u.userId, { pickId, date, worked });
  }
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json({ ...(await planTimes(p.id)), confirmed: r.confirmed });
}
