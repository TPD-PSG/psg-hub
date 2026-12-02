// Post a test message to a Teams channel (2 Dec 2026).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { testChannel } from "@/lib/teams";
import { teamsAdmin, teamsView } from "../../../shared";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await teamsAdmin();
  if ("error" in a) return a.error;
  const c = await prisma.teamsChannel.findUnique({ where: { id: Number((await ctx.params).id) || 0 } });
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ok = await testChannel(c);
  return NextResponse.json({ ok, ...(await teamsView()) }, { status: ok ? 200 : 502 });
}
