// Marketing module (6 Dec 2026, build pack "PSG Hub – Marketing module"). Who sees which brand, who
// approves, and the lists shared by the routes and screens. The proxy already limits /api/marketing
// to people with the Marketing section (and admins); these helpers add the per-brand rules.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { companyLimit } from "@/lib/companyScope";
import { CHANNELS, POST_STATUSES } from "@/lib/marketingCore";

export { CHANNELS, POST_STATUSES };

export type MarketingUser = { userId: number; admin: boolean; limit: number[] | null };

/** Signed-in staff for the Marketing routes (the proxy has checked the Marketing section). */
export async function marketingUser(): Promise<MarketingUser | { error: NextResponse }> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const userId = Number(u.id);
  return { userId, admin: u.role === "admin", limit: await companyLimit(userId) };
}

/** Brands this person may see: all, or (limited to some companies) only those companies' brands. */
export const brandWhere = (m: MarketingUser) => (m.limit === null ? {} : { entityId: { in: m.limit } });

/** Posts this person may see (posts with no brand are hidden from people limited to companies). */
export const postWhere = (m: MarketingUser) => (m.limit === null ? {} : { brand: { entityId: { in: m.limit } } });

/** Can this person see a brand? */
export async function seesBrand(m: MarketingUser, brandId: number | null | undefined): Promise<boolean> {
  if (m.limit === null) return true;
  if (!brandId) return false;
  const b = await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { entityId: true } });
  return !!b && b.entityId != null && m.limit.includes(b.entityId);
}

/** May this person approve the brand's items? Its named approvers; with none named, admins. */
export async function approvesBrand(m: MarketingUser, brandId: number): Promise<boolean> {
  const named = await prisma.marketingBrandApprover.findMany({ where: { brandId }, select: { userId: true } });
  return named.length ? named.some(a => a.userId === m.userId) : m.admin;
}

export const ADMIN_ONLY = () => NextResponse.json({ error: "Only admins can change brand settings" }, { status: 403 });

/** This month as YYYY-MM (UK time). */
export const ukMonth = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit" }).format(d).slice(0, 7);

/** Assets this person may see: limited people see their companies' brands and productions only. */
export const assetWhere = (m: MarketingUser) => (m.limit === null ? {} : { OR: [{ brand: { entityId: { in: m.limit } } }, { production: { entityId: { in: m.limit } } }] });

/** Productions this person may see, for sign-off and rights requests. */
export const productionWhere = (m: MarketingUser) => (m.limit === null ? {} : { entityId: { in: m.limit } });

/**
 * A brand that posts on another brand's accounts shows that brand's connection for each channel
 * (Rentals & Crew uses PSG's LinkedIn, Facebook and Instagram).
 */
export function sharedChannels<C extends { platform: string; status: string }, B extends { channels: C[]; accountsFrom?: { channels: { platform: string; status: string; accountName?: string | null; tokenExpiresAt?: Date | null }[] } | null }>(b: B): C[] {
  if (!b.accountsFrom) return b.channels;
  return b.channels.map(c => {
    const o = b.accountsFrom!.channels.find(x => x.platform === c.platform);
    return o ? { ...c, ...o, platform: c.platform } : { ...c, status: "not_connected" };
  });
}
