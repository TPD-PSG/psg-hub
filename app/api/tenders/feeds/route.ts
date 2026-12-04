// Tender feeds (directors and BD): POST starts a check of Find a Tender and Contracts Finder now; PUT saves
// the CPV codes and keywords the daily check looks for.
import { NextResponse } from "next/server";
import { tenderViewer } from "@/lib/tenders";
import { feedSettings, feedsRunning, saveFeedSettings, startFeeds } from "@/lib/tenderFeeds";
import { cleanSettings } from "@/lib/tenderFeedsCore";

export async function POST() {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  if (!v.full) return NextResponse.json({ error: "Directors and BD check the feeds" }, { status: 403 });
  // Find a Tender can take minutes: the check carries on after this answers, and the page refreshes
  if (!feedsRunning()) startFeeds().catch(e => console.error("[tender-feeds]", e));
  return NextResponse.json({ started: true }, { status: 202 });
}

export async function PUT(req: Request) {
  const v = await tenderViewer();
  if ("error" in v) return v.error;
  if (!v.full) return NextResponse.json({ error: "Directors and BD change the feed settings" }, { status: 403 });
  const s = cleanSettings(await req.json().catch(() => null));
  if ("error" in s) return NextResponse.json({ error: s.error }, { status: 400 });
  await saveFeedSettings(s);
  return NextResponse.json(await feedSettings());
}
