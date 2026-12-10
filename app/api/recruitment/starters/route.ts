// Recruitment stage 5 (10 Dec 2026): new starters (signed offers), with their onboarding progress.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { listStarters } from "@/lib/recruitmentOffers";

export async function GET() {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  return NextResponse.json(await listStarters(me));
}
