// "Post anything due now" (Marketing stage 1e, admins). The server also does this every five
// minutes and in the daily job; this is for checking straight away. Only scheduled (approved)
// posts whose time has come are sent.
import { NextResponse } from "next/server";
import { marketingUser } from "@/lib/marketing";
import { runDuePosts } from "@/lib/marketingPosting";

export const dynamic = "force-dynamic";

export async function POST() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  return NextResponse.json(await runDuePosts());
}
