// Marketing stage 3e (6 Dec 2026): the SocialPilot switch-over against the database. Posts for a
// brand that uses another brand's accounts (Rentals & Crew on PSG's) count for those accounts.
import { prisma } from "@/lib/prisma";
import { deliver } from "@/lib/notifyPrefs";
import { DIRECT_CHANNELS } from "@/lib/marketingPostingCore";
import { CLEAN_DAYS, switchState } from "@/lib/marketingSwitchCore";

export async function switchOver(now = new Date()) {
  const brands = await prisma.marketingBrand.findMany({ select: { id: true, name: true, accountsFromId: true } });
  const on = new Map(brands.map(b => [b.id, b.accountsFromId ?? b.id]));
  const channels = await prisma.marketingChannel.findMany({ where: { status: "connected", platform: { in: [...DIRECT_CHANNELS] } }, select: { brandId: true, platform: true } });
  const accounts = channels.filter(c => on.get(c.brandId) === c.brandId).map(c => ({ brandId: c.brandId, brand: brands.find(b => b.id === c.brandId)?.name ?? "", channel: c.platform }));
  const posts = await prisma.marketingPost.findMany({ where: { channel: { in: [...DIRECT_CHANNELS] }, status: { in: ["posted", "failed"] }, updatedAt: { gte: new Date(now.getTime() - 400 * 86400e3) } }, select: { brandId: true, channel: true, status: true, publishedAt: true, updatedAt: true } });
  const state = switchState(accounts, posts.map(p => ({ ...p, brandId: p.brandId == null ? null : on.get(p.brandId) ?? p.brandId })), now);
  const s = await prisma.marketingSettings.findUnique({ where: { id: 1 }, select: { switchReadyAt: true, socialPilotCancelledAt: true, socialPilotCancelledBy: true } });
  const by = s?.socialPilotCancelledBy ? await prisma.user.findUnique({ where: { id: s.socialPilotCancelledBy }, select: { name: true } }) : null;
  return { ...state, cleanDays: CLEAN_DAYS, readyAt: s?.switchReadyAt ?? null, cancelledAt: s?.socialPilotCancelledAt ?? null, cancelledBy: by?.name ?? null };
}

/** The daily job: the first time every account has had its clean month, tell the admins (once). */
export async function checkSwitchOver(now = new Date()): Promise<boolean> {
  const st = await switchOver(now);
  if (!st.ready || st.readyAt || st.cancelledAt) return false;
  await prisma.marketingSettings.upsert({ where: { id: 1 }, create: { id: 1, switchReadyAt: now }, update: { switchReadyAt: now } });
  const admins = (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })).map(u => u.id);
  await deliver(admins.map(userId => ({ userId, kind: "marketing_switch" as const, link: "/marketing", title: "Direct posting has had a clean month: SocialPilot can be cancelled", body: "Cancel the subscription in SocialPilot's own billing page, then press \"SocialPilot is cancelled\" on Marketing › Overview." }))).catch(e => console.error("[switch-over alert]", e instanceof Error ? e.message : e));
  return true;
}
