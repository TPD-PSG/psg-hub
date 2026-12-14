// A TV screen's feed (14 Dec 2026): no login, the token in the link is the key. View only.
import { NextResponse } from "next/server";
import { screenFeed } from "@/lib/tvScreen";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const feed = await screenFeed((await params).token);
  if (!feed) return NextResponse.json({ error: "This screen's link has been switched off" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json(feed, { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
