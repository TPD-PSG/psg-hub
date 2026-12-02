// Add a Teams channel: POST { name, webhookUrl, kinds } (2 Dec 2026).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isWebhookUrl } from "@/lib/teamsRules";
import { teamsAdmin, CHANNEL_KINDS, teamsView } from "../shared";

export async function POST(req: Request) {
  const a = await teamsAdmin();
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
  const url = typeof b.webhookUrl === "string" ? b.webhookUrl.trim() : "";
  const kinds = Array.isArray(b.kinds) ? b.kinds : [];
  if (!name) return NextResponse.json({ error: "Give the channel a name" }, { status: 400 });
  if (!isWebhookUrl(url) || url.length > 2000) return NextResponse.json({ error: "That isn't a Teams Workflows webhook link. In Teams, use the channel's Workflows → \"Post to a channel when a webhook request is received\", then copy the link it gives." }, { status: 400 });
  if (!kinds.every((k: unknown) => typeof k === "string" && CHANNEL_KINDS.includes(k))) return NextResponse.json({ error: "Unknown notification" }, { status: 400 });
  await prisma.teamsChannel.create({ data: { name, webhookUrl: url, kinds: JSON.stringify([...new Set(kinds)]) } });
  return NextResponse.json(await teamsView(), { status: 201 });
}
