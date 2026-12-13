// Apps space, wave 2 (13 Dec 2026): customer look-up. One search sent to every live app at once (company name,
// contact name or email, 2–100 characters); results by app, and the same customer across apps together.
// Anyone who can see Apps (checked fresh). The apps' answers are untrusted (lib/appsActionsCore.ts).
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { lookupAll } from "@/lib/appsActions";
import { crossMatches, lookupQuery } from "@/lib/appsActionsCore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const q = lookupQuery(new URL(req.url).searchParams.get("q"));
  if (!q) return NextResponse.json({ error: "Type 2 to 100 characters" }, { status: 400 });
  const results = await lookupAll(q);
  return NextResponse.json({ q, results, together: crossMatches(results) }, { headers: { "cache-control": "no-store" } });
}
