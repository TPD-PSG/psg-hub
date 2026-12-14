// Calendar feed links (14 Dec 2026). Each person has at most one; only its SHA-256 is kept, in
// Settings, so the link is shown once when made. A new link or "turn off" stops the old one at once.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { sha256 } from "@/lib/appAuthCore";
import { calendarEvents } from "@/lib/calendarEvents";
import { feedIcs, feedTokenKey, feedUserKey, TOKEN_RE, type FeedEvent } from "@/lib/calendarFeedCore";

const origin = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
export const feedUrl = (token: string) => `${origin()}/api/calendar-feed/${token}`;

export async function feedIsOn(userId: number) {
  return !!(await prisma.setting.findUnique({ where: { key: feedUserKey(userId) } }));
}

export async function turnFeedOff(userId: number) {
  const mine = await prisma.setting.findUnique({ where: { key: feedUserKey(userId) } });
  if (!mine) return;
  await prisma.setting.deleteMany({ where: { key: { in: [feedTokenKey(mine.value), feedUserKey(userId)] } } });
}

/** A new link (any old one stops working). Returns the full address, shown to them once. */
export async function newFeedLink(userId: number) {
  const token = crypto.randomBytes(32).toString("hex");
  const hash = sha256(token);
  await prisma.$transaction(async tx => {
    const mine = await tx.setting.findUnique({ where: { key: feedUserKey(userId) } });
    if (mine) await tx.setting.deleteMany({ where: { key: feedTokenKey(mine.value) } });
    await tx.setting.upsert({ where: { key: feedUserKey(userId) }, create: { key: feedUserKey(userId), value: hash }, update: { value: hash } });
    await tx.setting.create({ data: { key: feedTokenKey(hash), value: String(userId) } });
  });
  return feedUrl(token);
}

/** The feed for a link, as the person sees their calendar now; null if the link is off or they've left. */
export async function feedFor(token: string, now = new Date()): Promise<string | null> {
  if (!TOKEN_RE.test(token)) return null;
  const row = await prisma.setting.findUnique({ where: { key: feedTokenKey(sha256(token)) } });
  if (!row) return null;
  const user = await prisma.user.findUnique({ where: { id: Number(row.value) }, select: { id: true, name: true, role: true, permissions: true, deactivatedAt: true } });
  if (!user || user.deactivatedAt) return null;
  const events = (await calendarEvents({ id: user.id, role: user.role, permissions: user.permissions })) as FeedEvent[];
  return feedIcs(events, { origin: origin(), name: user.name, now });
}
