// Recruitment stage 6 (10 Dec 2026): reports. GET ?from=YYYY-MM-DD&to=YYYY-MM-DD&company=PSG|TWS
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { recReports } from "@/lib/recruitmentPool";

export async function GET(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const u = new URL(req.url);
  return NextResponse.json(await recReports(me, u.searchParams.get("from"), u.searchParams.get("to"), u.searchParams.get("company")));
}
