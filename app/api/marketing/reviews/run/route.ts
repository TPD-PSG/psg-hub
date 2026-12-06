// "Check now" for Google reviews (Marketing stage 3b, admins): read new reviews straight away instead
// of waiting for the hourly check.
import { NextResponse } from "next/server";
import { marketingUser } from "@/lib/marketing";
import { runReviews } from "@/lib/marketingGbp";

export const dynamic = "force-dynamic";

export async function POST() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  try { return NextResponse.json(await runReviews()); }
  catch (e) { return NextResponse.json({ error: `Google: ${e instanceof Error ? e.message : e}` }, { status: 502 }); }
}
