// Apps space, wave 2 (13 Dec 2026): "Send me a test now": today's daily summary to your own email address.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { sendTestSummary } from "@/lib/appsAlerts";

export const dynamic = "force-dynamic";

export async function POST() {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const r = await sendTestSummary(who);
  return NextResponse.json(r.ok ? { ok: true, message: `Sent to ${who.email}` } : r, { status: r.ok ? 200 : 502 });
}
