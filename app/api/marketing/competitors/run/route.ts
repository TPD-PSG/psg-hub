// "Check now" for competitor watch (Marketing stage 3d-1, admins): read their pages and the news and
// write this week's summary straight away (one small Claude call if anything is new).
import { NextResponse } from "next/server";
import { marketingUser } from "@/lib/marketing";
import { runCompetitors } from "@/lib/marketingCompetitors";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  return NextResponse.json(await runCompetitors());
}
