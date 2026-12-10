// Recruitment stage 2 (10 Dec 2026): the public jobs feed the two websites read. ?site=tws gives The
// Workshop Stoke's jobs only; otherwise both companies'. Only published, approved, open jobs not past
// their closing date. Public: no sign-in, nothing personal in it.
import { NextResponse } from "next/server";
import { careersFeed } from "@/lib/recruitmentCareers";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const site = new URL(req.url).searchParams.get("site");
  const jobs = await careersFeed(site === "tws" ? "tws" : site === "psg" ? "psg" : null);
  return NextResponse.json({ jobs, updatedAt: new Date().toISOString() }, { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" } });
}
