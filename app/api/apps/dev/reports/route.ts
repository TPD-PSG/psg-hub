// Apps development stage 5 (15 Dec 2026): every open bug, piece of feedback and support message across the apps,
// with the emails the Hub couldn't match to an app ("To sort"). POST { pasted } files a pasted email under the app
// its addresses point to (or To sort). Apps tick to look; "Can act in the apps" to paste.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { addPastedEmail, openReports } from "@/lib/devApps";
import { parsePastedEmail } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  return NextResponse.json({ reports: await openReports() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const body = await req.json().catch(() => null) as { pasted?: unknown } | null;
  const e = parsePastedEmail(body?.pasted);
  if ("error" in e) return NextResponse.json(e, { status: 400 });
  const r = await addPastedEmail(null, e, { id: who.id, name: who.name });
  return "error" in r ? NextResponse.json(r, { status: 400 }) : NextResponse.json({ report: r }, { status: 201 });
}
