// Apps development stage 4 (15 Dec 2026): close a week to development (holiday) or open it again ("Can act in the apps").
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { setClosedWeek } from "@/lib/devApps";
import { mondayOf } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => null) as { weekStart?: unknown; closed?: unknown; reason?: unknown } | null;
  const day = typeof b?.weekStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.weekStart) && !Number.isNaN(Date.parse(b.weekStart)) ? b.weekStart : null;
  if (!day) return NextResponse.json({ error: "Say which week" }, { status: 400 });
  const reason = typeof b?.reason === "string" ? b.reason.replace(/\s+/g, " ").trim().slice(0, 80) || null : null;
  await setClosedWeek(mondayOf(day), b?.closed !== false, reason, { id: who.id, name: who.name });
  return NextResponse.json({ ok: true });
}
