// Phone apps stage 10 (switch-over, 11 Dec 2026): the store links, the web crew app's warn and off
// dates (Hub Settings → Phone app switch-over), who has which app, and sending "Get the app". The
// message goes by email (never to test or review addresses) and by WhatsApp to people who chose
// WhatsApp, with a Hub notification that's also the record of who was asked and when. Rules in
// lib/appSwitchoverCore.
import { prisma } from "@/lib/prisma";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { whatsappFor } from "@/lib/whatsapp";
import { appsFor } from "@/lib/appAuthCore";
import { isReviewEmail } from "@/lib/appReviewCore";
import { appsNeeded, crewAppMode, hasLink, inviteEmail, inviteText, noEmail, readDates, readLinks, type AppName, type CrewAppDates, type StoreLinks } from "@/lib/appSwitchoverCore";

const LINKS_KEY = "app_store_links", DATES_KEY = "web_crew_app_dates";
export const INVITE_KIND = "app_invite";
/** Not sent again to the same person within this long (a second click, or Send all twice). */
const AGAIN_AFTER_MS = 24 * 3600_000;

const origin = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
const read = async (key: string) => (await prisma.setting.findUnique({ where: { key } }))?.value ?? null;
const write = (key: string, value: string) => prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });

export const storeLinks = async (): Promise<StoreLinks> => readLinks(await read(LINKS_KEY));
export const crewAppDates = async (): Promise<CrewAppDates> => readDates(await read(DATES_KEY));
export const saveLinks = (l: StoreLinks) => write(LINKS_KEY, JSON.stringify(l));
export const saveDates = (d: CrewAppDates) => write(DATES_KEY, JSON.stringify(d));
/** What the web crew app does today, and the links to show with it. */
export async function crewAppNow() {
  const [dates, links] = await Promise.all([crewAppDates(), storeLinks()]);
  return { mode: crewAppMode(dates), dates, links };
}

export type Person = {
  id: number; name: string | null; email: string; role: string; may: AppName[];
  phones: { app: AppName; platform: string | null; lastUsedAt: string }[]; needs: AppName[];
  whatsapp: boolean; invitedAt: string | null;
};

/** Everyone with a login who may use an app, with what they have and when they were last asked. */
export async function people(): Promise<Person[]> {
  const users = await prisma.user.findMany({
    where: { deactivatedAt: null, role: { not: "client" } },
    select: { id: true, name: true, email: true, role: true, whatsappOptIn: true, mobile: true,
      homeEntity: { select: { hasSpace: true, archived: true, spaceKind: true } }, crewEntry: { select: { worksFor: true } },
      appDevices: { where: { revokedAt: null }, select: { app: true, platform: true, lastUsedAt: true }, orderBy: { lastUsedAt: "desc" } } },
    orderBy: { name: "asc" },
  });
  const ids = users.map(u => u.id);
  const [profiles, invites] = await Promise.all([
    prisma.staffProfile.findMany({ where: { email: { in: users.filter(u => u.role === "freelancer").map(u => u.email) } }, select: { email: true } }),
    prisma.notification.groupBy({ by: ["userId"], where: { userId: { in: ids }, kind: INVITE_KIND }, _max: { createdAt: true } }),
  ]);
  const workshop = new Set(profiles.map(p => p.email));
  const asked = new Map(invites.map(i => [i.userId, i._max.createdAt]));
  return users.filter(u => !isReviewEmail(u.email)).map(u => {
    const home = u.homeEntity && u.homeEntity.hasSpace && !u.homeEntity.archived ? (u.homeEntity.spaceKind ?? "workshop") : null;
    const may = appsFor({ role: u.role, homeKind: home, crewWorksFor: u.crewEntry?.worksFor ?? null, workshopProfile: workshop.has(u.email) });
    const phones = u.appDevices.map(d => ({ app: (d.app === "tws" ? "tws" : "psg") as AppName, platform: d.platform, lastUsedAt: d.lastUsedAt.toISOString() }));
    return { id: u.id, name: u.name, email: u.email, role: u.role, may, phones, needs: appsNeeded(may, [...new Set(phones.map(p => p.app))]),
      whatsapp: u.whatsappOptIn && !!u.mobile, invitedAt: asked.get(u.id)?.toISOString() ?? null };
  }).filter(p => p.may.length);
}

export async function status() {
  const [now, list] = await Promise.all([crewAppNow(), people()]);
  const count = (app: AppName) => ({ may: list.filter(p => p.may.includes(app)).length, have: list.filter(p => p.may.includes(app) && !p.needs.includes(app)).length });
  return { ...now, people: list, counts: { psg: count("psg"), tws: count("tws") }, emailOn: mailConfigured() };
}

/**
 * Send "Get the app" to these people (or everyone who still needs an app), for the apps they need
 * that have a store link. Skips anyone asked in the last day. Never throws for one person.
 */
export async function sendInvites(only?: number[]) {
  const [links, list] = await Promise.all([storeLinks(), people()]);
  const since = Date.now() - AGAIN_AFTER_MS;
  const res = { asked: 0, emailed: 0, whatsapp: 0, skipped: [] as { name: string; why: string }[] };
  const page = `${origin()}/get-app`;
  for (const p of list) {
    if (only && !only.includes(p.id)) continue;
    const name = p.name ?? p.email;
    const apps = p.needs.filter(a => hasLink(links, a));
    if (!p.needs.length) { if (only) res.skipped.push({ name, why: "already has the app" }); continue; }
    if (!apps.length) { res.skipped.push({ name, why: "no store link yet for their app" }); continue; }
    if (p.invitedAt && Date.parse(p.invitedAt) > since) { res.skipped.push({ name, why: "asked in the last day" }); continue; }
    const t = inviteText(apps);
    const link = `/get-app${apps.length === 1 ? `?app=${apps[0]}` : ""}`;
    await prisma.notification.create({ data: { userId: p.id, title: t.title, body: t.body, link, kind: INVITE_KIND } });
    res.asked++;
    if (mailConfigured() && !noEmail(p.email)) {
      try {
        const m = inviteEmail(p.name, apps, links, `${page}${apps.length === 1 ? `?app=${apps[0]}` : ""}`);
        await sendEmail({ to: p.email, subject: m.subject, html: m.html, fromName: apps.length === 1 && apps[0] === "tws" ? "TWS Hub" : "PSG Hub" });
        res.emailed++;
      } catch (e) { console.error("[app-invite] email", e instanceof Error ? e.message : e); }
    }
    if (p.whatsapp) res.whatsapp += await whatsappFor([p.id], { kind: INVITE_KIND, title: t.title, body: t.body, link });
  }
  return res;
}
