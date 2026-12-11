// Phone apps stage 10 (switch-over), the rules with no database: store links, the web crew app's
// warn and off dates, and who the "Get the app" message is for. Toby's answers (11 Dec 2026):
// everyone with a login who hasn't got their app (PSG Hub, TWS Hub or both), by email and by WhatsApp
// for those who chose it; the web crew app warns first, then turns off, on dates an admin picks.
export type AppName = "psg" | "tws";
export type StoreLinks = Record<AppName, { ios: string | null; android: string | null }>;
export type CrewAppDates = { warnFrom: string | null; offFrom: string | null };
export type CrewAppMode = "on" | "warn" | "off";

export const APP_NAME: Record<AppName, string> = { psg: "PSG Hub", tws: "TWS Hub" };
export const NO_LINKS: StoreLinks = { psg: { ios: null, android: null }, tws: { ios: null, android: null } };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STORE = { ios: /^https:\/\/apps\.apple\.com\/[^\s"<>]+$/, android: /^https:\/\/play\.google\.com\/store\/apps\/details\?id=[A-Za-z0-9._]+[^\s"<>]*$/ };

/** Check store links from the admin form: an App Store or Google Play address, or empty. */
export function checkLinks(b: unknown): { links: StoreLinks } | { error: string } {
  const out: StoreLinks = { psg: { ios: null, android: null }, tws: { ios: null, android: null } };
  const o = (b && typeof b === "object" ? b : {}) as Record<string, Record<string, unknown> | undefined>;
  for (const app of ["psg", "tws"] as const) {
    for (const kind of ["ios", "android"] as const) {
      const raw = o[app]?.[kind];
      const v = typeof raw === "string" ? raw.trim() : "";
      if (!v) continue;
      if (v.length > 300 || !STORE[kind].test(v)) return { error: `${APP_NAME[app]}: the ${kind === "ios" ? "App Store link starts https://apps.apple.com/" : "Google Play link starts https://play.google.com/store/apps/details?id="}` };
      out[app][kind] = v;
    }
  }
  return { links: out };
}

/** Read the saved links (bad or missing parts are left empty). */
export function readLinks(raw: string | null | undefined): StoreLinks {
  try { const r = checkLinks(JSON.parse(raw ?? "{}")); return "links" in r ? r.links : NO_LINKS; } catch { return NO_LINKS; }
}

/** Check the web crew app's dates: each a day or empty; off can't be before the warning. */
export function checkDates(b: unknown): { dates: CrewAppDates } | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const day = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const warnFrom = day(o.warnFrom), offFrom = day(o.offFrom);
  if (warnFrom && !DAY.test(warnFrom)) return { error: "The warning date isn't right" };
  if (offFrom && !DAY.test(offFrom)) return { error: "The switch-off date isn't right" };
  if (warnFrom && offFrom && offFrom < warnFrom) return { error: "The switch-off date is on or after the warning date" };
  return { dates: { warnFrom, offFrom } };
}

export function readDates(raw: string | null | undefined): CrewAppDates {
  try { const r = checkDates(JSON.parse(raw ?? "{}")); return "dates" in r ? r.dates : { warnFrom: null, offFrom: null }; } catch { return { warnFrom: null, offFrom: null }; }
}

/** Today in the UK, as a day. */
export const ukToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(now);

/** What the web crew app does today: works as now, works with a "Use the app" banner, or is off. */
export function crewAppMode(d: CrewAppDates, today = ukToday()): CrewAppMode {
  if (d.offFrom && today >= d.offFrom) return "off";
  if (d.warnFrom && today >= d.warnFrom) return "warn";
  return "on";
}

export const hasLink = (l: StoreLinks, app: AppName) => !!(l[app].ios || l[app].android);

/** Addresses that never get email: test and review logins. */
export const noEmail = (email: string) => /\.(test|invalid|example|localhost)$/i.test(email.trim());

/** The apps this person still needs: the ones they may use, less the ones signed in on a phone. */
export const appsNeeded = (may: AppName[], have: AppName[]) => may.filter(a => !have.includes(a));

/** The "Get the app" message, for email and the Hub notification. */
export function inviteText(apps: AppName[]) {
  const names = apps.map(a => APP_NAME[a]).join(" and ");
  return {
    title: `Get the ${names} app`,
    body: `${names} is now an app for your phone: your work, shifts, documents to sign and messages, with notifications and no signal needed for most things. Sign in with your Hub email; we email you a code.`,
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The email: a hello, what it is, and the store buttons for each app they need. */
export function inviteEmail(name: string | null, apps: AppName[], links: StoreLinks, pageUrl: string) {
  const t = inviteText(apps);
  const btn = (href: string, label: string) => `<a href="${esc(href)}" style="display:inline-block;background:#0d1266;color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px;margin:4px 8px 4px 0;font-weight:600">${esc(label)}</a>`;
  const blocks = apps.map(a => {
    const l = links[a];
    const b = [l.ios ? btn(l.ios, "App Store (iPhone)") : "", l.android ? btn(l.android, "Google Play (Android)") : ""].join("");
    return `<p style="margin:16px 0 4px"><strong>${APP_NAME[a]}</strong></p><p style="margin:0">${b || "Coming soon to the stores."}</p>`;
  }).join("");
  const first = (name ?? "").trim().split(/\s+/)[0];
  return {
    subject: t.title,
    html: `<p>Hello${first ? ` ${esc(first)}` : ""},</p><p>${esc(t.body)}</p>${blocks}<p style="margin-top:16px">Or open <a href="${esc(pageUrl)}">${esc(pageUrl)}</a> on your phone.</p>`,
  };
}
