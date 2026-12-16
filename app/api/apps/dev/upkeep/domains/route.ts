// Apps development stage 9 (16 Dec 2026): a domain has been renewed: POST { name, renewsOn } gives its next date.
// Needs "Can act in the apps". (Domains are added on each app's Launch and money tab.)
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { domainRenewed, upkeepView } from "@/lib/devHealth";
import { isDay } from "@/lib/devHealthCore";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof b.name !== "string" || !b.name) return NextResponse.json({ error: "Which domain?" }, { status: 400 });
  if (!isDay(b.renewsOn)) return NextResponse.json({ error: "Give the next renewal date" }, { status: 400 });
  const r = await domainRenewed(b.name, b.renewsOn, { id: who.id, name: who.name });
  return r ? NextResponse.json({ ok: true, ...(await upkeepView()) }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
