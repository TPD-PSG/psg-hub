// Apps development stage 9 (16 Dec 2026): Health and renewals across the apps. GET with the Apps tick; POST adds a
// renewal (key rotation, backup test, package updates, developer account…) and needs "Can act in the apps".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { addRenewal, upkeepView } from "@/lib/devHealth";
import { parseRenewal } from "@/lib/devHealthCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  return NextResponse.json(await upkeepView(), { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const p = parseRenewal(b, true);
  if ("error" in p) return NextResponse.json(p, { status: 400 });
  if (typeof b.appKey === "string" && b.appKey) {
    const app = await getDevApp(b.appKey);
    if (!app) return NextResponse.json({ error: "No such app" }, { status: 400 });
    p.patch.appId = app.id;
  }
  const renewal = await addRenewal(p.patch, { id: who.id, name: who.name });
  return NextResponse.json({ renewal, ...(await upkeepView()) }, { status: 201 });
}
