// Apps development stage 4 (15 Dec 2026): PSG Hub notices (e.g. emergency fixes only). Look with the Apps tick;
// set one up with "Can act in the apps". It shows to every Hub user from its start date.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { listNotices, saveNotice } from "@/lib/devApps";
import { parseNotice } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  return NextResponse.json({ notices: await listNotices() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const parsed = parseNotice(await req.json().catch(() => null), true);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const n = await saveNotice(null, parsed.patch, { id: who.id, name: who.name });
  return n && "error" in n ? NextResponse.json(n, { status: 400 }) : NextResponse.json({ notice: n }, { status: 201 });
}
