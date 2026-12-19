// Checks a brand form (Marketing › Brands, budgets & approvers) before it's saved.
import { prisma } from "@/lib/prisma";
import { CHANNELS } from "@/lib/marketingCore";

type Fields = { name?: string; color?: string | null; voice?: string | null; guidance?: string | null; entityId?: number | null; active?: boolean; accountsFromId?: number | null; isApp?: boolean; appKey?: string | null };
type Out = { fields: Fields; channels: string[]; approverIds: number[]; hasChannels: boolean; hasApprovers: boolean };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

export async function brandData(body: Record<string, unknown>, creating: boolean, selfId?: number): Promise<Out | { error: string }> {
  const fields: Fields = {};
  if (creating || "name" in body) {
    const name = text(body.name, 80);
    if (!name) return { error: "Give the brand a name" };
    fields.name = name;
  }
  if ("color" in body) {
    const c = text(body.color, 7);
    if (c && !/^#[0-9a-f]{6}$/i.test(c)) return { error: "Pick a colour" };
    fields.color = c;
  }
  if ("voice" in body) fields.voice = text(body.voice, 2000);
  if ("guidance" in body) fields.guidance = text(body.guidance, 4000);
  if ("active" in body) fields.active = body.active !== false;
  // PSG mailing list (19 Dec 2026): an app brand shows in the list's Apps section; its app key is how
  // the app names itself when it sends contacts in
  if ("isApp" in body) fields.isApp = body.isApp === true;
  if ("appKey" in body) {
    const k = text(body.appKey, 40)?.toLowerCase() ?? null;
    if (k && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(k)) return { error: "The app key is lower-case letters, numbers and dashes, e.g. stage-door" };
    if (k && (await prisma.marketingBrand.findFirst({ where: { appKey: k, ...(selfId ? { id: { not: selfId } } : {}) }, select: { id: true } }))) return { error: "Another brand already has that app key" };
    fields.appKey = k;
  }
  if ("entityId" in body) {
    const id = body.entityId == null || body.entityId === "" ? null : Number(body.entityId);
    if (id !== null && !(await prisma.entity.findUnique({ where: { id }, select: { id: true } }))) return { error: "That company isn't in the Hub" };
    fields.entityId = id;
  }
  const hasChannels = Array.isArray(body.channels);
  const channels = hasChannels ? [...new Set((body.channels as unknown[]).map(String))] : [];
  if (channels.some(c => !CHANNELS.some(x => x.key === c))) return { error: "Unknown channel" };
  // Posting on another brand's accounts (a division of it): its channels must be ones that brand has
  if ("accountsFromId" in body) {
    const id = body.accountsFromId == null || body.accountsFromId === "" ? null : Number(body.accountsFromId);
    if (id !== null) {
      if (id === selfId) return { error: "A brand can't post on its own accounts through itself" };
      const owner = await prisma.marketingBrand.findUnique({ where: { id }, select: { accountsFromId: true } });
      if (!owner) return { error: "That brand isn't in the Hub" };
      if (owner.accountsFromId) return { error: "Pick a brand that has its own accounts" };
      if (selfId && (await prisma.marketingBrand.count({ where: { accountsFromId: selfId } }))) return { error: "Other brands post on this brand's accounts, so it must keep its own" };
    }
    fields.accountsFromId = id;
  }
  const ownerId = "accountsFromId" in body ? fields.accountsFromId ?? null : selfId ? (await prisma.marketingBrand.findUnique({ where: { id: selfId }, select: { accountsFromId: true } }))?.accountsFromId ?? null : null;
  if (ownerId && hasChannels) {
    const has = (await prisma.marketingChannel.findMany({ where: { brandId: ownerId }, select: { platform: true } })).map(c => c.platform);
    const missing = channels.filter(c => !has.includes(c));
    if (missing.length) {
      const owner = await prisma.marketingBrand.findUnique({ where: { id: ownerId }, select: { name: true } });
      return { error: `${owner?.name ?? "That brand"} doesn't have ${missing.map(c => CHANNELS.find(x => x.key === c)?.label ?? c).join(", ")}: add it there first` };
    }
  }
  const hasApprovers = Array.isArray(body.approverIds);
  const approverIds = hasApprovers ? [...new Set((body.approverIds as unknown[]).map(Number))] : [];
  if (approverIds.length) {
    const ok = await prisma.user.count({ where: { id: { in: approverIds }, deactivatedAt: null, role: { in: ["admin", "member"] } } });
    if (ok !== approverIds.length) return { error: "Approvers must be PSG staff" };
  }
  return { fields, channels, approverIds, hasChannels, hasApprovers };
}
