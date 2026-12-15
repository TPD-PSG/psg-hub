// Apps development (15 Dec 2026): every app in the Apps area. Anyone with the Apps tick may look (checked fresh).
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { listDevApps } from "@/lib/devApps";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  return NextResponse.json({ apps: await listDevApps(), canManage: who.canManage }, { headers: { "cache-control": "no-store" } });
}
