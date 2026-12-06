// Marketing › Overview: the SocialPilot switch-over (stage 3e). GET: each connected account's clean
// month so far. POST { cancelled: true | false } (admins): SocialPilot has been cancelled (in
// SocialPilot itself) or that was pressed by mistake. The Hub never touches the subscription.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { switchOver } from "@/lib/marketingSwitch";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  return NextResponse.json({ ...(await switchOver()), admin: m.admin });
}

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can say SocialPilot is cancelled" }, { status: 403 });
  const { cancelled } = await req.json().catch(() => ({}));
  if (typeof cancelled !== "boolean") return NextResponse.json({ error: "Cancelled, or not?" }, { status: 400 });
  const data = cancelled ? { socialPilotCancelledAt: new Date(), socialPilotCancelledBy: m.userId } : { socialPilotCancelledAt: null, socialPilotCancelledBy: null };
  await prisma.marketingSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  await prisma.marketingAudit.create({ data: { action: "changed", userId: m.userId, channel: "socialpilot", title: cancelled ? "SocialPilot cancelled" : "SocialPilot back on" } }).catch(() => {});
  return NextResponse.json({ ...(await switchOver()), admin: m.admin });
}
