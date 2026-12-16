// Apps development stage 10 (16 Dec 2026): the ideas inbox. GET with the Apps tick; POST (an idea added by the Apps
// people, scores allowed) needs "Can act in the apps". Staff send theirs through /api/app-ideas.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { addIdea, listIdeas } from "@/lib/devIdeas";
import { parseIdea } from "@/lib/devIdeasCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  return NextResponse.json({ ideas: await listIdeas() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const p = parseIdea(((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>, true);
  if ("error" in p) return NextResponse.json(p, { status: 400 });
  const idea = await addIdea(p.patch, { id: who.id, name: who.name }, { scores: true });
  if ("error" in idea) return NextResponse.json(idea, { status: 400 });
  return NextResponse.json({ idea, ideas: await listIdeas() }, { status: 201 });
}
