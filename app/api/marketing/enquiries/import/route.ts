// The enquiries inbox (stage 2e, 6 Dec 2026): the app's own 15-minute loop calls this
// (scripts/invoice-import.js from start.sh, with x-cron-secret), as can an admin. Each unread email
// in MARKETING_ENQUIRIES_MAILBOX becomes a lead. Does nothing until that address is set.
import { sameSecret } from "@/lib/sameSecret";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { readEnquiriesInbox } from "@/lib/marketingLeads";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const isCron = sameSecret(req.headers.get("x-cron-secret"), secret);
  if (!isCron) {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Only an admin can read the enquiries inbox" }, { status: 403 });
  }
  const r = await readEnquiriesInbox();
  if ("off" in r) return NextResponse.json({ off: true });
  return NextResponse.json({ ...r, summary: `${r.read} read, ${r.added} new lead${r.added === 1 ? "" : "s"}` }, { status: r.error ? 502 : 200 });
}
