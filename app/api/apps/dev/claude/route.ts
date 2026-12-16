// Apps development stage 11 (16 Dec 2026): Ask Claude. GET: past answers here and this month's spend; POST: ask.
// Only people who can act in the apps (Toby's answer). Claude's suggestions change nothing until added.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { askClaude, askClaudeOn, runsFor, spendNow } from "@/lib/devClaude";
import type { ClaudeScope } from "@/lib/devClaudeCore";

export const dynamic = "force-dynamic";
// Claude can take a minute or two on a big plan
export const maxDuration = 300;

async function where(scope: unknown, appKey: unknown, ideaId: unknown): Promise<{ scope: ClaudeScope; appId?: number; ideaId?: number } | { error: string; status: number }> {
  if (scope === "app") {
    const app = typeof appKey === "string" ? await getDevApp(appKey) : null;
    return app ? { scope, appId: app.id } : { error: "No such app", status: 404 };
  }
  if (scope === "idea") {
    const id = Number(ideaId);
    const idea = Number.isInteger(id) && id > 0 ? await prisma.devIdea.findUnique({ where: { id }, select: { id: true } }) : null;
    return idea ? { scope, ideaId: idea.id } : { error: "No such idea", status: 404 };
  }
  if (scope === "schedule") return { scope };
  return { error: "Ask about an app, the dev schedule or an idea", status: 400 };
}

export async function GET(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const q = new URL(req.url).searchParams;
  const w = await where(q.get("scope"), q.get("appKey"), q.get("ideaId"));
  if ("error" in w) return NextResponse.json({ error: w.error }, { status: w.status });
  return NextResponse.json({ runs: await runsFor(w), spend: await spendNow(), on: askClaudeOn() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const question = typeof b.question === "string" ? b.question.trim().slice(0, 2000) : "";
  if (!question) return NextResponse.json({ error: "What would you like to ask?" }, { status: 400 });
  const w = await where(b.scope, b.appKey, b.ideaId);
  if ("error" in w) return NextResponse.json({ error: w.error }, { status: w.status });
  const fromWeek = typeof b.fromWeek === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.fromWeek) ? b.fromWeek : undefined;
  const recent = await prisma.devClaudeRun.count({ where: { userId: who.id, createdAt: { gte: new Date(Date.now() - 3600e3) } } });
  if (recent >= 30) return NextResponse.json({ error: "That's a lot of questions in an hour: try again later" }, { status: 429 });
  const r = await askClaude({ ...w, question, fromWeek }, { id: who.id, name: who.name });
  if ("code" in r) return NextResponse.json({ error: r.error, spend: await spendNow() }, { status: r.code });
  return NextResponse.json({ run: r, spend: await spendNow() }, { status: 201 });
}
