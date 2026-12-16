// Apps development stage 10 (16 Dec 2026): any PSG staff can send an idea for a new app or a feature of an app.
// GET: the apps to choose from and the person's own ideas (with what was decided); POST: a new idea. Staff only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { addIdea, myIdeas } from "@/lib/devIdeas";
import { parseIdea } from "@/lib/devIdeasCore";

export const dynamic = "force-dynamic";

async function staff() {
  const s = await requireStaff();
  if ("error" in s) return s;
  const u = await prisma.user.findUnique({ where: { id: s.userId }, select: { id: true, name: true, deactivatedAt: true } });
  if (!u || u.deactivatedAt) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { id: u.id, name: u.name };
}

export async function GET() {
  const who = await staff();
  if ("error" in who) return who.error;
  const apps = await prisma.devApp.findMany({ select: { key: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return NextResponse.json({ apps, ideas: await myIdeas(who.id) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const who = await staff();
  if ("error" in who) return who.error;
  // Only what the form sends: no scores or decisions from here
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const p = parseIdea({ title: b.title, detail: b.detail, appKey: b.appKey }, true);
  if ("error" in p) return NextResponse.json(p, { status: 400 });
  const recent = await prisma.devIdea.count({ where: { fromUserId: who.id, createdAt: { gte: new Date(Date.now() - 3600e3) } } });
  if (recent >= 20) return NextResponse.json({ error: "That's a lot of ideas in an hour: try again later" }, { status: 429 });
  const idea = await addIdea(p.patch, who);
  if ("error" in idea) return NextResponse.json(idea, { status: 400 });
  return NextResponse.json({ idea, ideas: await myIdeas(who.id) }, { status: 201 });
}
