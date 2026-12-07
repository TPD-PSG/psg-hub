// Replacing TeamTrack, stage 2b: who could fill a role on a crew booking, for the picker: does the role,
// tickets in date, can't-work days and other work on those days (every company's, labels only).
import { NextRequest, NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { candidates, findPlan } from "@/lib/crewPicks";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const c = await candidates(p, req.nextUrl.searchParams.get("roleId") ?? "");
  if (!c) return NextResponse.json({ error: "That role isn't on the plan" }, { status: 400 });
  return NextResponse.json(c);
}
