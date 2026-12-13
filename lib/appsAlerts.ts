// The Apps space's alerts (13 Dec 2026, wave 2), server side: a Hub notification to every Apps viewer when a new
// failed bill appears in an app's feed, and the daily/weekly summary email. Run every five minutes from
// instrumentation.ts (live server only), like the Hub's other scheduled jobs. What was already notified and when
// each email last went are kept in the Setting table (no new tables). Plain rules: lib/appsSummaryCore.ts.
import { prisma } from "@/lib/prisma";
import { canSeeApps } from "@/lib/permissions";
import { deliver } from "@/lib/notifyPrefs";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { appsHealth, appsOverview } from "@/lib/appsFeed";
import type { AppsOverview } from "@/lib/appsFeedCore";
import { buildSummary, dueNow, londonClock, parsePrefs, summaryHtml, summarySubject, type SummaryPrefs } from "@/lib/appsSummaryCore";

const NOTIFIED_KEY = "apps.failedBillsNotified";
const LAST_KEY = "apps.summaryLast";
const prefsKey = (userId: number) => `apps.summaryPrefs.${userId}`;
const origin = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";

async function getSetting(key: string) { return (await prisma.setting.findUnique({ where: { key } }))?.value ?? null; }
async function setSetting(key: string, value: string) { await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } }); }

/** Everyone who can see the Apps section right now (admins, and PSG staff with the Apps tick). */
export async function appsViewers(): Promise<{ id: number; name: string; email: string; role: string }[]> {
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, name: true, email: true, role: true, permissions: true } });
  return users.filter(u => canSeeApps(u.role, u.permissions)).map(({ permissions: _p, ...u }) => u); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/** Where the Apps pages are: the first Apps space switched on, else /apps (which says how to switch one on). */
export async function appsHome(): Promise<string> {
  const e = await prisma.entity.findFirst({ where: { hasSpace: true, archived: false, spaceKind: "apps", slug: { not: null } }, select: { slug: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return e?.slug ? `/spaces/${e.slug}` : "/apps";
}

/** New failed bills get one notification each (to every Apps viewer). The first time an app's feed is read
 *  connected, its bills are only remembered, so connecting an app doesn't send a pile of old ones. */
export async function notifyFailedBills(o: AppsOverview): Promise<number> {
  let store: { seen: string[]; ids: string[] } = { seen: [], ids: [] };
  try { const v = JSON.parse((await getSetting(NOTIFIED_KEY)) ?? "{}"); store = { seen: Array.isArray(v.seen) ? v.seen : [], ids: Array.isArray(v.ids) ? v.ids : [] }; } catch { /* start again */ }
  const connected = o.apps.filter(r => r.ok).map(r => r.key as string);
  const fresh = o.failedBills.filter(b => store.seen.includes(b.app) && !store.ids.includes(`${b.app}:${b.id}`));
  const newApps = connected.filter(k => !store.seen.includes(k));
  if (fresh.length || newApps.length) {
    const ids = [...new Set([...o.failedBills.map(b => `${b.app}:${b.id}`), ...store.ids])].slice(0, 500);
    await setSetting(NOTIFIED_KEY, JSON.stringify({ seen: [...store.seen, ...newApps], ids }));
  }
  if (!fresh.length) return 0;
  const people = await appsViewers();
  const link = `${await appsHome()}/apps/payments`;
  await deliver(fresh.flatMap(b => people.map(p => ({
    userId: p.id, kind: "app_failed_payment" as const,
    title: `${b.appName}: payment failed for ${b.account}`.slice(0, 200),
    body: `£${(b.totalPence / 100).toFixed(2)}${b.period ? ` for ${b.period}` : ""}. Open PSG Apps to see it.`,
    link,
  }))));
  return fresh.length;
}

export async function prefsFor(user: { id: number; role: string }): Promise<SummaryPrefs> {
  return parsePrefs(await getSetting(prefsKey(user.id)), user.role);
}
export async function setPrefs(userId: number, p: SummaryPrefs) {
  await setSetting(prefsKey(userId), JSON.stringify({ daily: p.daily === true, weekly: p.weekly === true }));
}

/** Build and send one summary to one address. */
async function sendSummary(to: string, kind: "daily" | "weekly", o: AppsOverview, home: string) {
  const s = buildSummary(o, await appsHealth(), kind);
  await sendEmail({ to, subject: summarySubject(s), html: summaryHtml(s, `${origin()}${home}`, `${origin()}${home}/apps/emails`) });
}

/** "Send me a test now": today's daily summary to the person asking. */
export async function sendTestSummary(user: { email: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!mailConfigured()) return { ok: false, error: "The Hub's email isn't set up (Microsoft 365)" };
  try {
    await sendSummary(user.email, "daily", await appsOverview({ fresh: true }), await appsHome());
    return { ok: true };
  } catch (e) {
    console.error("[apps summary] test", e);
    return { ok: false, error: "Couldn't send it: the email service refused" };
  }
}

/** The scheduled part: new failed bills, then any summary that's due (each once a day, from 07:30 London). */
export async function runAppsAlerts(now = new Date()): Promise<{ failed: number; daily: number; weekly: number }> {
  const o = await appsOverview();
  const failed = await notifyFailedBills(o).catch(e => { console.error("[apps alerts] failed bills", e); return 0; });
  let last: { daily?: string; weekly?: string } = {};
  try { last = JSON.parse((await getSetting(LAST_KEY)) ?? "{}"); } catch { last = {}; }
  const due = dueNow(now, last);
  if (!due.daily && !due.weekly) return { failed, daily: 0, weekly: 0 };
  // Marked as sent first, so a slow send or a restart never sends it twice
  const today = londonClock(now).date;
  await setSetting(LAST_KEY, JSON.stringify({ ...last, ...(due.daily ? { daily: today } : {}), ...(due.weekly ? { weekly: today } : {}) }));
  if (!mailConfigured()) return { failed, daily: 0, weekly: 0 };
  const people = await appsViewers();
  const home = await appsHome();
  const fresh = await appsOverview({ fresh: true });
  let daily = 0, weekly = 0;
  for (const p of people) {
    const pr = await prefsFor(p);
    for (const kind of ["daily", "weekly"] as const) {
      if (!due[kind] || !pr[kind]) continue;
      try { await sendSummary(p.email, kind, fresh, home); if (kind === "daily") daily++; else weekly++; }
      catch (e) { console.error(`[apps summary] ${kind} to user ${p.id}`, e instanceof Error ? e.message : e); }
    }
  }
  return { failed, daily, weekly };
}
