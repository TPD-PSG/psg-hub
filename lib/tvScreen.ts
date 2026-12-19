// TV screens (14 Dec 2026): reading and looking after screens. The screen's link carries a long random
// token; that is its only key, so it opens nothing but its own view-only feed.
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { todayPage, crewPage, buildsPage, yardPage, hsPage, whatsNewPage, needsPage, moneyPage, appsPage } from "@/lib/tvScreenPages";
import { announcementOn, idList, isNight, moneyAllowed, pageList, placeLabel, seasonalMode, TV_PAGES } from "@/lib/tvScreenCore";
export * from "@/lib/tvScreenCore";

export const newScreenToken = () => "tv_" + randomBytes(24).toString("base64url");
export const validScreenToken = (t: unknown): t is string => typeof t === "string" && /^tv_[A-Za-z0-9_-]{32}$/.test(t);

export async function adminOnly() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin") return { error: NextResponse.json({ error: "Only admins set up TV screens" }, { status: 403 }) };
  return { userId: Number(u.id) };
}

type Row = Awaited<ReturnType<typeof prisma.tvScreen.findMany>>[number];
/** A screen as Admin sees it. */
export function adminScreen(s: Row) {
  return {
    id: s.id, name: s.name, place: s.place, placeLabel: placeLabel(s.place), entityId: s.entityId, token: s.token, active: s.active,
    pages: pageList(s.pages, s.place, true), secondsPerPage: s.secondsPerPage, dayStart: s.dayStart, dayEnd: s.dayEnd, seasonal: seasonalMode(s.seasonal),
    showMoney: moneyAllowed(s.place, s.showMoney), managerIds: idList(s.managerIds),
    lastSeenAt: s.lastSeenAt?.toISOString() ?? null, createdAt: s.createdAt.toISOString(),
    announcement: s.announcement, announcementUntil: s.announcementUntil?.toISOString() ?? null, announcementBy: s.announcementBy,
    announcementOn: announcementOn(s, new Date()),
  };
}

/** Admins, or staff named on a screen (stage 4): who may type its announcement and change its pages. */
export async function screenPerson() {
  const u = (await auth())?.user as { id?: string; role?: string; name?: string | null; email?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin" && u.role !== "member") return { error: NextResponse.json({ error: "Only PSG staff look after TV screens" }, { status: 403 }) };
  const id = Number(u.id);
  return { id, admin: u.role === "admin", name: (u.name || u.email || "Someone").slice(0, 80), mayRun: (s: { managerIds: string }) => u.role === "admin" || idList(s.managerIds).includes(id) };
}

/** What the TV itself gets: its settings, look and (later stages) each page's data. Null if the link is wrong or switched off. */
/** The Hub's chosen season and amount: the screen isn't signed in, so it can't read the settings itself. */
async function hubSeason() {
  const rows = await prisma.setting.findMany({ where: { key: { in: ["seasonal_mode", "seasonal_intensity"] } } });
  const v = (k: string) => rows.find(r => r.key === k)?.value ?? null;
  return { seasonMode: v("seasonal_mode"), seasonIntensity: v("seasonal_intensity") };
}

/** This Hub version: the deployed commit on Railway, else when this server started (each deploy starts a new one). */
const HUB_VERSION = process.env.RAILWAY_GIT_COMMIT_SHA || process.env.RAILWAY_DEPLOYMENT_ID || `boot-${Date.now()}`;

export async function screenFeed(token: string, now = new Date()) {
  if (!validScreenToken(token)) return null;
  const s = await prisma.tvScreen.findUnique({ where: { token } });
  if (!s || !s.active) return null;
  // Last seen: written at most every few minutes, so Admin can tell a screen that's gone quiet
  if (!s.lastSeenAt || now.getTime() - s.lastSeenAt.getTime() > 4 * 60e3) {
    await prisma.tvScreen.update({ where: { id: s.id }, data: { lastSeenAt: now } }).catch(() => null);
  }
  const e = s.entityId ? await prisma.entity.findUnique({ where: { id: s.entityId }, select: { name: true, shortName: true, color: true, logoMime: true, archived: true } }) : null;
  const company = e && !e.archived ? e : null;
  const ready = new Set<string>(TV_PAGES.filter(p => p.ready).map(p => p.key));
  const pages = pageList(s.pages, s.place, s.showMoney).filter(k => ready.has(k));
  // Each page's data, only for the pages this screen shows; a page that fails to load is left out
  const [today, crew, builds, yard] = await Promise.all([
    pages.includes("today") ? todayPage(now).catch(e => { console.error("[tv] today", e); return null; }) : null,
    pages.includes("crew") ? crewPage(now).catch(e => { console.error("[tv] crew", e); return null; }) : null,
    pages.includes("builds") ? buildsPage(now).catch(e => { console.error("[tv] builds", e); return null; }) : null,
    pages.includes("yard") ? yardPage(now, s.place).catch(e => { console.error("[tv] yard", e); return null; }) : null,
  ]);
  // Money: pageList has already dropped it unless this is a PSG office screen with money ticked
  const money = pages.includes("money") && moneyAllowed(s.place, s.showMoney) ? await moneyPage(now, company ? s.entityId : null).catch(e => { console.error("[tv] money", e); return null; }) : null;
  // Apps: pageList has already dropped it unless this is a PSG office screen; income only with money ticked
  const apps = pages.includes("apps") ? await appsPage(moneyAllowed(s.place, s.showMoney)).catch(e => { console.error("[tv] apps", e); return null; }) : null;
  const [hs, whatsnew, needs] = await Promise.all([
    pages.includes("hs") ? hsPage(now, company ? s.entityId : null).catch(e => { console.error("[tv] hs", e); return null; }) : null,
    pages.includes("whatsnew") ? whatsNewPage(now).catch(e => { console.error("[tv] whatsnew", e); return null; }) : null,
    pages.includes("needs") ? needsPage(now).catch(e => { console.error("[tv] needs", e); return null; }) : null,
  ]);
  const announcement = announcementOn(s, now) ? { text: s.announcement!.trim(), by: s.announcementBy, at: s.announcementAt?.toISOString() ?? null } : null;
  // A day with no crew jobs on skips the Crew & staff out page (Toby, 14 Dec 2026)
  // …and pages with nothing to say are skipped too: no announcement up, no new notes, nothing needing anyone
  const shown = pages.filter(k => !(k === "crew" && crew && crew.jobs.length === 0) && !(k === "announcements" && !announcement)
    && !(k === "whatsnew" && whatsnew && whatsnew.length === 0) && !(k === "needs" && needs && needs.length === 0));
  return {
    data: { today, crew, builds, yard, hs, whatsnew, needs, announcement, money, apps },
    name: s.name,
    place: placeLabel(s.place),
    secondsPerPage: s.secondsPerPage,
    dayStart: s.dayStart,
    dayEnd: s.dayEnd,
    night: isNight(s.dayStart, s.dayEnd, now),
    // The Hub's seasonal effect (Admin settings), for this screen to play as it's set to
    seasonal: seasonalMode(s.seasonal), ...(await hubSeason()),
    look: {
      company: company ? company.shortName || company.name : "Production Solutions Group",
      color: company?.color && /^#[0-9a-f]{6}$/i.test(company.color) ? company.color : "#0a193d",
      logoUrl: company?.logoMime ? `/api/tv/${token}/logo` : "/psg-logo.png",
      // Sized copies (19 Dec 2026): older TV browsers shrink a big picture badly, so each place gets one close to
      // the size it shows at. small: the corner and the night clock; large: the Welcome page.
      logoSmall: company?.logoMime ? `/api/tv/${token}/logo?h=160` : "/tv/psg-logo-160.png",
      logoLarge: company?.logoMime ? `/api/tv/${token}/logo?h=400` : "/tv/psg-logo-400.png",
    },
    pages: shown.length ? shown : ["welcome"],
    at: now.toISOString(),
    // Which Hub version sent this: a screen that sees it change reloads itself
    version: HUB_VERSION,
  };
}
export type ScreenFeed = NonNullable<Awaited<ReturnType<typeof screenFeed>>>;
