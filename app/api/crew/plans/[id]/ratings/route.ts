// Replacing TeamTrack, stage 5d (7 Dec 2026): rating the crew on a booking. GET: everyone booked who can
// be rated, with every rating given on this job; POST {pickId, score 1–5, note} rates someone (again
// changes your rating). Only people with the Crew permission (and directors) see or give ratings here.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { findPlan } from "@/lib/crewPicks";
import { planRatings, rateFromHub } from "@/lib/crewRatings";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const NO = "Ratings are for people with the Crew permission";

export async function GET(_req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: NO }, { status: 403 });
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ people: await planRatings(p.id), me: `u${u.userId}` });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: NO }, { status: 403 });
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const me = await prisma.user.findUnique({ where: { id: u.userId }, select: { id: true, name: true } });
  if (!me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const r = await rateFromHub(p.id, Number(b.pickId), me, b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ people: await planRatings(p.id), me: `u${u.userId}` });
}
