// Change a Teams channel: PATCH { name?, kinds?, active?, webhookUrl? }; DELETE removes it (2 Dec 2026).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isWebhookUrl } from "@/lib/teamsRules";
import { teamsAdmin, CHANNEL_KINDS, teamsView } from "../../shared";

type Ctx = { params: Promise<{ id: string }> };
const find = async (ctx: Ctx) => prisma.teamsChannel.findUnique({ where: { id: Number((await ctx.params).id) || 0 } });

export async function PATCH(req: Request, ctx: Ctx) {
  const a = await teamsAdmin();
  if ("error" in a) return a.error;
  const c = await find(ctx);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const data: { name?: string; kinds?: string; active?: boolean; webhookUrl?: string; lastError?: null } = {};
  if ("name" in b) { const n = typeof b.name === "string" ? b.name.trim().slice(0, 80) : ""; if (!n) return NextResponse.json({ error: "Give the channel a name" }, { status: 400 }); data.name = n; }
  if ("kinds" in b) {
    if (!Array.isArray(b.kinds) || !b.kinds.every((k: unknown) => typeof k === "string" && CHANNEL_KINDS.includes(k))) return NextResponse.json({ error: "Unknown notification" }, { status: 400 });
    data.kinds = JSON.stringify([...new Set(b.kinds)]);
  }
  if ("active" in b) data.active = b.active === true;
  if ("webhookUrl" in b) {
    const u = typeof b.webhookUrl === "string" ? b.webhookUrl.trim() : "";
    if (!isWebhookUrl(u) || u.length > 2000) return NextResponse.json({ error: "That isn't a Teams Workflows webhook link" }, { status: 400 });
    data.webhookUrl = u; data.lastError = null;
  }
  await prisma.teamsChannel.update({ where: { id: c.id }, data });
  return NextResponse.json(await teamsView());
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const a = await teamsAdmin();
  if ("error" in a) return a.error;
  const c = await find(ctx);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.teamsChannel.delete({ where: { id: c.id } });
  return NextResponse.json(await teamsView());
}
