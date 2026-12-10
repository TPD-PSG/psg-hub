// Recruitment overview (build plan stage 1, 10 Dec 2026): open jobs, Needs you and the jobs list.
// Hub staff only; ?company=PSG or TWS filters to one company.
import { NextResponse } from "next/server";
import { recMe, recOverview } from "@/lib/recruitment";
import { isRecCode } from "@/lib/recruitmentCore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const raw = new URL(req.url).searchParams.get("company");
  return NextResponse.json(await recOverview(me, isRecCode(raw) ? raw : null));
}
