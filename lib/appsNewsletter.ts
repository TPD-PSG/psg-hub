// PSG mailing list stage 6 (19 Dec 2026): the monthly Apps newsletter, drafting and sending. Rules in
// lib/appsNewsletterCore.ts. It goes only from the apps address (MARKETING_APPS_NEWSLETTER_FROM, the
// news@production-solutions.app shared mailbox): until that's set it can be drafted and tested, never approved.
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/mail";
import { deliver, wantsEmail } from "@/lib/notifyPrefs";
import { NextResponse } from "next/server";
import { marketingUser, ukMonth } from "@/lib/marketing";
import { canReceive, newsletterEmail } from "@/lib/marketingEmailCore";
import { preferencesUrl, unsubscribeUrl } from "@/lib/marketingEmail";
import { appsReason, draftDue, draftParts, draftWords, issueBody, monthLabel, partsOf, previousMonth, type DraftApp, type IssuePart } from "@/lib/appsNewsletterCore";

export const APPS_SENDER_ENV = "MARKETING_APPS_NEWSLETTER_FROM";
export const appsSender = () => process.env[APPS_SENDER_ENV]?.trim() || null;
const BRAND = { name: "PSG Apps", color: "#13203a" };

/** Everyone in Marketing who sees every brand (the Apps newsletter spans all the app brands). */
export async function appsUser() {
  const m = await marketingUser();
  if ("error" in m) return m;
  if (m.limit !== null) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return m;
}

/** The app brands (switched on), in their menu order. */
export const appBrands = () => prisma.marketingBrand.findMany({ where: { isApp: true, active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, appKey: true } });

/** What each app brand did in a month: releases from its Hub Apps page, and its roadmap's Now and Next cards. */
async function draftApps(month: string): Promise<DraftApp[]> {
  const brands = await appBrands();
  const out: DraftApp[] = [];
  for (const b of brands) {
    // The brand's app: linked on the app's Rules and brand, or the one with its key
    const keys = b.appKey ? [b.appKey, b.appKey.replace(/-/g, "")] : [];
    const app = await prisma.devApp.findFirst({ where: { OR: [{ brandId: b.id }, ...(keys.length ? [{ key: { in: keys } }, { feedKey: { in: keys } }] : [])] }, orderBy: { id: "asc" }, select: { id: true } });
    if (!app) continue;
    const [releases, roadmap] = await Promise.all([
      prisma.devRelease.findMany({ where: { appId: app.id, releasedOn: { startsWith: month } }, orderBy: { releasedOn: "asc" }, select: { version: true, notes: true } }),
      prisma.devRoadmapItem.findMany({ where: { appId: app.id, column: { in: ["now", "next"] } }, orderBy: { sortOrder: "asc" }, select: { column: true, title: true } }),
    ]);
    out.push({ brandId: b.id, name: b.name, releases, roadmap });
  }
  return out;
}

/** Make the draft for a month (nothing if there is one). Returns it, or null if no app has anything to say. */
export async function makeDraft(month: string) {
  const had = await prisma.marketingAppsIssue.findUnique({ where: { month } });
  if (had) return had;
  const parts = draftParts(await draftApps(month));
  if (!parts.length) return null;
  const issue = await prisma.marketingAppsIssue.create({ data: { month, ...draftWords(month), parts: JSON.stringify(parts) } }).catch(() => null);
  return issue ?? prisma.marketingAppsIssue.findUnique({ where: { month } });
}

/** Who may approve it: the app brands' named approvers; with none named, admins. */
export async function appsApprovers(): Promise<number[]> {
  const brands = await appBrands();
  const named = await prisma.marketingBrandApprover.findMany({ where: { brandId: { in: brands.map(b => b.id) } }, select: { userId: true } });
  if (named.length) return [...new Set(named.map(n => n.userId))];
  return (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id);
}

/** The live server's hourly look: on the 1st (to the 7th) draft last month's issue and tell the approvers. */
export async function runAppsDraft(now = new Date()): Promise<{ drafted: string | null }> {
  const ukDay = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric" }).format(now));
  const month = previousMonth(ukMonth(now));
  if (!draftDue(ukDay, !!(await prisma.marketingAppsIssue.findUnique({ where: { month }, select: { id: true } })))) return { drafted: null };
  const issue = await makeDraft(month);
  if (!issue) return { drafted: null };
  const userIds = await appsApprovers();
  const link = `/marketing?tab=email#apps-newsletter`;
  const title = `The ${monthLabel(month)} PSG Apps newsletter is ready to check`;
  await deliver(userIds.map(userId => ({ userId, title, link, kind: "marketing_apps_newsletter" as const })));
  const want = await wantsEmail(userIds, "marketing_apps_newsletter");
  const base = (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
  for (const u of await prisma.user.findMany({ where: { id: { in: userIds.filter(id => want.has(id)) } }, select: { email: true } })) {
    if (!u.email) continue;
    await sendEmail({ to: u.email, subject: title, html: `<p>The Hub has drafted the ${monthLabel(month)} PSG Apps newsletter from the apps' release notes and roadmaps.</p><p>Check it, change anything you like, then approve it and it goes straight out: <a href="${base}${link}">open it in the Hub</a>.</p>` }).catch(e => console.error("[apps newsletter]", e instanceof Error ? e.message : e));
  }
  return { drafted: month };
}

/** People who'd get it now, with their parts: on the list for at least one app that has a part. */
export async function appsRecipients(parts: IssuePart[]) {
  const all = await prisma.marketingContact.findMany({ where: { unsubscribedAt: null, confirmedAt: { not: null } }, select: { id: true, email: true, consentSource: true, confirmedAt: true, unsubscribedAt: true, brandIds: true, token: true } });
  return all.map(c => ({ c, mine: parts.filter(p => canReceive(c, p.brandId)) })).filter(x => x.mine.length);
}

const emailFor = (subject: string, intro: string, mine: IssuePart[], token: string) =>
  newsletterEmail({ brand: BRAND.name, color: BRAND.color, subject, body: issueBody(intro, mine), unsubscribeUrl: unsubscribeUrl(token), preferencesUrl: preferencesUrl(token), reason: appsReason(mine) });

/** Send approved issues, up to `limit` emails this run (shared with the brand newsletters' 30 a tick). Consent and
 *  each person's apps are checked again for every email. */
export async function runAppsIssues(limit = 30): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  const from = appsSender();
  if (!from || limit <= 0) return out;
  const due = await prisma.marketingAppsIssue.findMany({ where: { status: { in: ["approved", "sending"] } }, orderBy: { approvedAt: "asc" } });
  for (const n of due) {
    const parts = partsOf(n.parts);
    if (n.status === "approved") {
      const list = await appsRecipients(parts);
      await prisma.marketingAppsIssueSend.createMany({ data: list.map(x => ({ issueId: n.id, contactId: x.c.id })) });
      await prisma.marketingAppsIssue.update({ where: { id: n.id }, data: { status: "sending", recipients: list.length } });
    }
    const batch = await prisma.marketingAppsIssueSend.findMany({ where: { issueId: n.id, sentAt: null, error: null }, take: Math.max(0, limit - out.sent - out.failed), include: { contact: true } });
    for (const s of batch) {
      const mine = parts.filter(p => canReceive(s.contact, p.brandId));
      if (!mine.length) { await prisma.marketingAppsIssueSend.update({ where: { id: s.id }, data: { error: "No longer on the list for these apps" } }); continue; }
      try {
        await sendEmail({ to: s.contact.email, subject: n.subject, html: emailFor(n.subject, n.intro, mine, s.contact.token), from });
        await prisma.marketingAppsIssueSend.update({ where: { id: s.id }, data: { sentAt: new Date() } });
        out.sent++;
      } catch (e) {
        await prisma.marketingAppsIssueSend.update({ where: { id: s.id }, data: { error: (e instanceof Error ? e.message : String(e)).slice(0, 300) } });
        out.failed++;
      }
    }
    const [sent, failed, left] = await Promise.all([
      prisma.marketingAppsIssueSend.count({ where: { issueId: n.id, sentAt: { not: null } } }),
      prisma.marketingAppsIssueSend.count({ where: { issueId: n.id, error: { not: null } } }),
      prisma.marketingAppsIssueSend.count({ where: { issueId: n.id, sentAt: null, error: null } }),
    ]);
    await prisma.marketingAppsIssue.update({ where: { id: n.id }, data: { sentCount: sent, failedCount: failed, ...(left ? {} : { status: "sent", sentAt: new Date() }) } });
    if (out.sent + out.failed >= limit) break;
  }
  return out;
}

/** The whole issue (every app's part) to one person, marked as a test. From the apps address when it's set. */
export async function sendAppsTest(issueId: number, to: string) {
  const n = await prisma.marketingAppsIssue.findUnique({ where: { id: issueId } });
  if (!n) throw new Error("That newsletter has gone");
  const parts = partsOf(n.parts);
  await sendEmail({ to, subject: `[Test] ${n.subject}`, html: newsletterEmail({ brand: BRAND.name, color: BRAND.color, subject: n.subject, body: issueBody(n.intro, parts), unsubscribeUrl: unsubscribeUrl("test"), preferencesUrl: preferencesUrl("test"), reason: "This is a test with every app's part: each person only gets the parts for their apps." }), from: appsSender() ?? undefined });
}

/** The page's view of an issue: the email as someone on every app would see it, and how many it would go to. */
export async function issueView(n: { id: number; month: string; subject: string; intro: string; parts: string; status: string; approvedAt: Date | null; sentAt: Date | null; recipients: number; sentCount: number; failedCount: number; lastError: string | null }) {
  const parts = partsOf(n.parts);
  const reach = ["draft", "approved"].includes(n.status) ? (await appsRecipients(parts)).length : n.recipients;
  return { ...n, parts, monthLabel: monthLabel(n.month), reach, html: newsletterEmail({ brand: BRAND.name, color: BRAND.color, subject: n.subject, body: issueBody(n.intro, parts), unsubscribeUrl: "#", reason: appsReason(parts) }) };
}

