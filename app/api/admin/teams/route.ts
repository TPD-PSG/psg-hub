// Admin → Hub Settings → Microsoft Teams (2 Dec 2026). GET: set up or not, who's connected, channels
// and recent failures. POST: send yourself a test message in Teams.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamsFor, teamsConfigured } from "@/lib/teams";
import { teamsAdmin, teamsView } from "./shared";

export async function GET() {
  const a = await teamsAdmin();
  if ("error" in a) return a.error;
  return NextResponse.json(await teamsView());
}

export async function POST() {
  const a = await teamsAdmin();
  if ("error" in a) return a.error;
  if (!teamsConfigured()) return NextResponse.json({ error: "The PSG Hub Teams app isn't set up on the server yet (see the steps)." }, { status: 409 });
  const me = await prisma.user.findUnique({ where: { id: a.userId }, select: { teamsConversationId: true } });
  if (!me?.teamsConversationId) return NextResponse.json({ error: "Your Teams isn't connected yet: open Teams, find the PSG Hub app and say hello to it." }, { status: 400 });
  const sent = await teamsFor([a.userId], { kind: "test", title: "Test from the PSG Hub", body: "Teams messages are working.", link: "/notifications?tab=settings" });
  if (!sent) return NextResponse.json({ error: "It didn't send. See the latest failures." }, { status: 502 });
  return NextResponse.json({ ok: true, ...(await teamsView()) });
}
