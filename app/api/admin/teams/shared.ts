import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { maskWebhook } from "@/lib/teamsRules";
import { NOTIFY_KINDS } from "@/lib/notifyKinds";
import { teamsStatus } from "@/lib/teams";

export async function teamsAdmin() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin") return { error: NextResponse.json({ error: "Only admins set up Teams" }, { status: 403 }) };
  return { userId: Number(u.id) };
}

/** Kinds a channel can have: staff ones (client and designer ones are about one client's builds). */
export const CHANNEL_KINDS: string[] = NOTIFY_KINDS.filter(k => k.audience === "staff").map(k => k.key);

/** A channel as the browser sees it: the webhook link is a secret, so only its end is shown. */
export const channelView = (c: { id: number; name: string; webhookUrl: string; kinds: string; active: boolean; lastPostedAt: Date | null; lastError: string | null }) => {
  let kinds: string[] = [];
  try { kinds = JSON.parse(c.kinds); } catch { /* none */ }
  return { id: c.id, name: c.name, webhook: maskWebhook(c.webhookUrl), kinds, active: c.active, lastPostedAt: c.lastPostedAt, lastError: c.lastError };
};

/** Everything Hub Settings → Microsoft Teams shows. */
export async function teamsView() {
  const s = await teamsStatus();
  return { ...s, channels: s.channels.map(channelView), catalogue: NOTIFY_KINDS.filter(k => CHANNEL_KINDS.includes(k.key)).map(k => ({ key: k.key, label: k.label, area: k.area })) };
}
