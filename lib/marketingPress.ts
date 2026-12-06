// Marketing stage 3d-2 (6 Dec 2026): press releases in the database. Approving a release (the brand's
// approver) makes one send row per journalist; the live server's five-minute tick sends them, 30 a
// time, each journalist on their own, checking again that they haven't unsubscribed. From
// MARKETING_NEWSLETTER_FROM, like newsletters. Opens aren't tracked.
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/mail";
import { extractJson } from "@/lib/claude";
import { brandIdsOf } from "@/lib/marketingEmailCore";
import { RELEASE_SCHEMA, RELEASE_SYSTEM, cleanRelease, releaseEmail, releasePrompt, releaseRecipients } from "@/lib/marketingPressCore";

const origin = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
export const mediaToken = () => crypto.randomBytes(24).toString("base64url");
export const mediaUnsubscribeUrl = (token: string) => `${origin()}/api/marketing/newsletter/unsubscribe-media?t=${encodeURIComponent(token)}`;

export const RELEASE_SELECT = { id: true, brandId: true, headline: true, body: true, embargoUntil: true, contactLine: true, mediaIds: true, status: true, approvedAt: true, sentAt: true, recipients: true, sentCount: true, failedCount: true, createdAt: true, updatedAt: true, brand: { select: { id: true, name: true, color: true } }, approvedBy: { select: { name: true } } } as const;

/** Everyone on the media list, with their brands read. */
export async function mediaList() {
  const all = await prisma.marketingMediaContact.findMany({ orderBy: [{ outlet: "asc" }, { name: "asc" }] });
  return all.map(m => ({ ...m, brandIds: brandIdsOf(m.brandIds) }));
}

/** Who a release would go to now. */
export async function recipientsOf(r: { brandId: number; mediaIds: string }) {
  return releaseRecipients(await mediaList(), r.brandId, brandIdsOf(r.mediaIds));
}

/** Approved: one row per journalist, sent by the tick. */
export async function startSending(releaseId: number, userId: number): Promise<{ ok: boolean; count?: number; error?: string }> {
  const r = await prisma.marketingPressRelease.findUnique({ where: { id: releaseId } });
  if (!r || r.status !== "draft") return { ok: false, error: "Only a draft can be approved" };
  const list = await recipientsOf(r);
  if (!list.length) return { ok: false, error: "Nobody on the media list for this brand yet" };
  const claimed = await prisma.marketingPressRelease.updateMany({ where: { id: releaseId, status: "draft" }, data: { status: "sending", approvedById: userId, approvedAt: new Date(), recipients: list.length } });
  if (claimed.count !== 1) return { ok: false, error: "It's already been approved" };
  await prisma.marketingPressSend.createMany({ data: list.map(m => ({ releaseId, mediaId: m.id })) });
  return { ok: true, count: list.length };
}

/** Send what's waiting, up to `limit` emails a run. */
export async function runPress(limit = 30): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  const due = await prisma.marketingPressRelease.findMany({ where: { status: "sending" }, orderBy: { approvedAt: "asc" }, include: { brand: { select: { name: true, color: true } } } });
  for (const r of due) {
    const batch = await prisma.marketingPressSend.findMany({ where: { releaseId: r.id, sentAt: null, error: null }, take: Math.max(0, limit - out.sent - out.failed), include: { media: true } });
    for (const s of batch) {
      if (s.media.unsubscribedAt || !brandIdsOf(s.media.brandIds).includes(r.brandId)) { await prisma.marketingPressSend.update({ where: { id: s.id }, data: { error: "No longer on the list" } }); continue; }
      try {
        await sendEmail({ to: s.media.email, subject: r.embargoUntil ? `EMBARGOED: ${r.headline}` : r.headline, html: releaseEmail({ brand: r.brand.name, color: r.brand.color, headline: r.headline, body: r.body, embargoUntil: r.embargoUntil, contactLine: r.contactLine, unsubscribeUrl: mediaUnsubscribeUrl(s.media.token) }), from: process.env.MARKETING_NEWSLETTER_FROM || undefined });
        await prisma.marketingPressSend.update({ where: { id: s.id }, data: { sentAt: new Date() } });
        out.sent++;
      } catch (e) {
        await prisma.marketingPressSend.update({ where: { id: s.id }, data: { error: (e instanceof Error ? e.message : String(e)).slice(0, 300) } });
        out.failed++;
      }
    }
    const [sent, failed, left] = await Promise.all([
      prisma.marketingPressSend.count({ where: { releaseId: r.id, sentAt: { not: null } } }),
      prisma.marketingPressSend.count({ where: { releaseId: r.id, error: { not: null } } }),
      prisma.marketingPressSend.count({ where: { releaseId: r.id, sentAt: null, error: null } }),
    ]);
    await prisma.marketingPressRelease.update({ where: { id: r.id }, data: { sentCount: sent, failedCount: failed, ...(left ? {} : { status: "sent", sentAt: new Date() }) } });
    if (!left) await prisma.marketingAudit.create({ data: { action: "posted", userId: r.approvedById, brandName: r.brand.name, channel: "press", title: r.headline.slice(0, 200), detail: `${sent} sent${failed ? `, ${failed} failed` : ""}` } }).catch(() => {});
    if (out.sent + out.failed >= limit) break;
  }
  return out;
}

/** The unsubscribe link in a release. */
export async function unsubscribeMedia(token: string) {
  const m = await prisma.marketingMediaContact.findUnique({ where: { token } });
  if (!m) return null;
  if (!m.unsubscribedAt) await prisma.marketingMediaContact.update({ where: { id: m.id }, data: { unsubscribedAt: new Date() } });
  return m;
}

/** "Draft with the bot": a release from the facts typed in, in the brand's voice (one Claude call). */
export async function draftRelease(brandId: number, facts: string): Promise<{ headline: string; body: string }> {
  const b = await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { name: true, voice: true, guidance: true } });
  if (!b) throw new Error("Which brand?");
  const x = await extractJson<unknown>({ model: "claude-sonnet-5-5", system: RELEASE_SYSTEM, content: [{ type: "text", text: releasePrompt({ brand: b.name, voice: b.voice, guidance: b.guidance, facts }) }], schema: RELEASE_SCHEMA as unknown as Record<string, unknown>, effort: "medium", maxTokens: 4000, feature: "marketing-press" });
  const r = cleanRelease(x);
  if (!r) throw new Error("The bot didn't write a release: write it yourself");
  return r;
}

/** "Send me a test": the release as a journalist would get it, to the person pressing. */
export async function sendPressTest(releaseId: number, to: string) {
  const r = await prisma.marketingPressRelease.findUnique({ where: { id: releaseId }, include: { brand: { select: { name: true, color: true } } } });
  if (!r) throw new Error("That release has gone");
  await sendEmail({ to, subject: `[Test] ${r.embargoUntil ? `EMBARGOED: ${r.headline}` : r.headline}`, html: releaseEmail({ brand: r.brand.name, color: r.brand.color, headline: r.headline, body: r.body, embargoUntil: r.embargoUntil, contactLine: r.contactLine, unsubscribeUrl: mediaUnsubscribeUrl("test") }), from: process.env.MARKETING_NEWSLETTER_FROM || undefined });
}
