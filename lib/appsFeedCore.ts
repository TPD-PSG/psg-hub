// The Apps space (13 Dec 2026): PSG's own software at a glance. Each app (x-over, Stage Door, Stagecycle,
// Nightrun; Stagestruck once it's live) answers GET /api/integrations/psg-hub/overview with the shared contract
// below (v1; contract: docs/APPS_FEED.md). An app marked `stage: "building"` has no feed yet and is never asked. This file is the plain part: the contract's types, checking a reply (it's untrusted),
// merging the inboxes and adding up the money. No fetching, no React, so Finance can use it later too.
// Money is integer pence GBP throughout. Browser-safe and importable by the tests (relative imports only).

// ── The contract (copied exactly from the shared contract, v1) ────────────────────────────────────────────
export type AppKey = "x-over" | "stage-door" | "stagecycle" | "nightrun" | "stagestruck" | "ticketnest";
export type MonthMoney = { billedPence: number; paidPence: number; owedPence: number; failedPence: number }; // totals INCLUDING VAT (totalPence)
export type InboxItem = {
  id: string;                       // stable, unique within the app, e.g. "ticket-1042"
  kind: "support" | "idea" | "request" | "signup" | "fault" | "suggestion";
  title: string;                    // short, e.g. "#1042 Can't export the call sheet"
  status: string;                   // human words, e.g. "Waiting for us", "New", "Pending approval"
  from?: string;                    // customer/company name (no email addresses)
  createdAt: string;
  url: string;                      // absolute link to that item in the app's staff admin
};
// Wave 2 (additive, still version 1): FAILED bills, newest first, max 20, last 60 days
export type FailedBill = { id: string; account: string; accountId: string; period: string; totalPence: number; failedAt: string; url: string };
// Wave 2: GET health, with the read-only feed token
export type Health = { ok: boolean; app: string; version?: string; startedAt: string; db: { ok: boolean; ms: number }; checks?: { label: string; ok: boolean; detail?: string }[]; errors24h?: number | null };
export const HEALTH_PATH = "/api/integrations/psg-hub/health";

export type Overview = {
  version: 1;
  app: AppKey;
  generatedAt: string;
  adminUrl: string;                 // absolute URL of the app's staff admin home
  inbox: InboxItem[];               // things waiting for PSG staff, newest first, max 50
  counts: { key: string; label: string; value: number; url?: string }[]; // 2–6 headline numbers
  customers: { paying: number; trial: number; total: number; newThisMonth: number }; // excludes PSG's own org and DEMO accounts
  money: {
    recurringPence: number | null;  // monthly recurring revenue, ex VAT; null if the app can't work it out
    thisMonth: MonthMoney;          // the current calendar month (UTC), by bill periodStart
    months: (MonthMoney & { month: string })[]; // last 6 calendar months including this one, oldest first, "YYYY-MM"
    note?: string;                  // one plain sentence on how it's calculated, if not obvious
  };
  extra?: { title: string; rows: { label: string; value: string }[] }[]; // optional app-specific panels
  failedBills?: FailedBill[];       // wave 2, optional: an app that hasn't added it yet sends none
};

// ── The apps ─────────────────────────────────────────────────────────────────────────────────────────────
/** `stage: "building"`: the app has no Hub feed yet. The Hub never calls it (no feed, health, look-up, actions or
 *  New account), shows it as "Being built" and leaves it out of totals and "connected" counts. Remove the flag
 *  (and set APPS_FEED_TOKEN_<env> / APPS_ADMIN_TOKEN_<env>) and it behaves like any other app. */
export type AppDef = { key: AppKey; name: string; colour: string; base: string; host: string; env: string; stage?: "building"; feedPath?: string };
export const APPS: AppDef[] = [
  { key: "x-over", name: "x-over", colour: "#E4572E", base: "https://www.x-over.app", host: "www.x-over.app", env: "XOVER" },
  { key: "stage-door", name: "Stage Door", colour: "#FFB020", base: "https://www.stage-door.app", host: "www.stage-door.app", env: "STAGE_DOOR" },
  { key: "stagecycle", name: "Stagecycle", colour: "#7FD1A3", base: "https://www.stagecycle.app", host: "www.stagecycle.app", env: "STAGECYCLE" },
  { key: "nightrun", name: "Nightrun", colour: "#FF8A3D", base: "https://www.night-run.app", host: "www.night-run.app", env: "NIGHTRUN" },
  // Being built (step 1 of 13): its step 11, "PSG admin overview", adds the feed. Then remove `stage`.
  { key: "stagestruck", name: "Stagestruck", colour: "#1FA6A0", base: "https://www.stage-struck.app", host: "www.stage-struck.app", env: "STAGESTRUCK", stage: "building" },
];
/** Apps whose numbers show only on their PSG Apps › Numbers tab (19 Dec 2026): not on the admin portal's Apps page,
 *  its totals, look-ups or New account. Ticketnest is its own company, so its feed sits at its own address. */
export const NUMBERS_ONLY_APPS: AppDef[] = [
  { key: "ticketnest", name: "Ticketnest", colour: "#D7263D", base: "https://app.ticketnest.uk", host: "app.ticketnest.uk", env: "TICKETNEST", feedPath: "/api/integrations/hub/overview" },
];
/** The feed for an app in PSG Apps (by its feed key), from either list. */
export const feedDefFor = (key: string | null): AppDef | null => [...APPS, ...NUMBERS_ONLY_APPS].find(a => a.key === key) ?? null;
/** True while an app has no Hub feed yet: never fetch it. */
export const isBuilding = (app: Pick<AppDef, "stage">): boolean => app.stage === "building";
/** The apps the Hub actually talks to. */
export const LIVE_APPS: AppDef[] = APPS.filter(a => !isBuilding(a));
export const BUILDING_NOTE = "Connects to the Hub when its PSG admin step is built.";
export const FEED_PATH = "/api/integrations/psg-hub/overview";
export const INBOX_KINDS: InboxItem["kind"][] = ["support", "idea", "request", "signup", "fault", "suggestion"];
export const KIND_LABEL: Record<InboxItem["kind"], string> = { support: "Support", idea: "Idea", request: "Request", signup: "Sign-up", fault: "Fault", suggestion: "Suggestion" };

/** An app's base address: APPS_FEED_URL_<SUFFIX> (local testing) or the app's own site. No trailing slash. */
export function appBase(app: AppDef, env: Record<string, string | undefined>): string {
  const override = env[`APPS_FEED_URL_${app.env}`]?.trim();
  const base = override && /^https?:\/\/[^\s/]+/i.test(override) ? override : app.base;
  return base.replace(/\/+$/, "");
}

/** The feed's address for an app. */
export function feedUrl(app: AppDef, env: Record<string, string | undefined>): string {
  return appBase(app, env) + FEED_PATH;
}

/** What asking an app (feed or health, with the read-only feed token) would mean: an app being built is never
 *  asked, an app with no APPS_FEED_TOKEN_<env> isn't either, otherwise the address and the token. */
export type FeedPlan = { building: true } | { noToken: true } | { url: string; token: string };
export function feedPlan(app: AppDef, env: Record<string, string | undefined>, path: string = FEED_PATH): FeedPlan {
  if (isBuilding(app)) return { building: true };
  const token = env[`APPS_FEED_TOKEN_${app.env}`]?.trim();
  if (!token) return { noToken: true };
  return { url: appBase(app, env) + path, token };
}

/** Why an app's feed didn't come back, in plain words for the card. */
export function failReason(f: { status?: number; timedOut?: boolean; noToken?: boolean; badReply?: boolean }): string {
  if (f.noToken) return "Token not set in the Hub";
  if (f.timedOut) return "Timed out";
  if (f.status) return `App returned ${f.status}`;
  if (f.badReply) return "App sent a reply the Hub couldn't read";
  return "Couldn't reach the app";
}

// ── Checking a reply (untrusted: only plain strings and finite numbers get through) ───────────────────────
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const text = (v: unknown, max = 200): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\p{Cc}/gu, " ").trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : null;
};
const int = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : 0);
const isoDate = (v: unknown): string | null => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

/** A link from the app, kept only if it's https:// on that app's own host (www. or not). */
export function safeAppUrl(v: unknown, app: AppDef): string | null {
  if (typeof v !== "string" || v.length > 2000 || !v.startsWith("https://")) return null;
  try {
    const u = new URL(v);
    const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
    if (u.protocol !== "https:" || u.username || u.password || bare(u.hostname) !== bare(app.host)) return null;
    return u.toString();
  } catch { return null; }
}

function monthMoney(v: unknown): MonthMoney {
  const m = obj(v) ?? {};
  return { billedPence: int(m.billedPence), paidPence: int(m.paidPence), owedPence: int(m.owedPence), failedPence: int(m.failedPence) };
}

/** The app's reply as the contract says, or null if it isn't one. Bad rows are dropped, not trusted. */
export function parseOverview(raw: unknown, app: AppDef): Overview | null {
  const o = obj(raw);
  if (!o || o.version !== 1 || o.app !== app.key) return null;
  const money = obj(o.money) ?? {};
  const cust = obj(o.customers) ?? {};
  const inbox: InboxItem[] = [];
  const seen = new Set<string>();
  for (const r of Array.isArray(o.inbox) ? o.inbox.slice(0, 50) : []) {
    const i = obj(r);
    const id = text(i?.id, 100), title = text(i?.title), createdAt = isoDate(i?.createdAt), url = safeAppUrl(i?.url, app);
    const kind = INBOX_KINDS.find(k => k === i?.kind);
    if (!i || !id || !title || !createdAt || !kind || seen.has(id)) continue;
    seen.add(id);
    inbox.push({ id, kind, title, status: text(i.status, 60) ?? "", ...(text(i.from, 120) ? { from: text(i.from, 120)! } : {}), createdAt, url: url ?? "" });
  }
  const counts = (Array.isArray(o.counts) ? o.counts : []).slice(0, 6).flatMap(r => {
    const c = obj(r);
    const key = text(c?.key, 60), label = text(c?.label, 60);
    if (!c || !key || !label || typeof c.value !== "number" || !Number.isFinite(c.value)) return [];
    const url = safeAppUrl(c.url, app);
    return [{ key, label, value: Math.round(c.value), ...(url ? { url } : {}) }];
  });
  const months = (Array.isArray(money.months) ? money.months : []).slice(-6).flatMap(r => {
    const m = obj(r);
    const month = typeof m?.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m.month) ? m.month : null;
    return month ? [{ month, ...monthMoney(m) }] : [];
  });
  const extra = (Array.isArray(o.extra) ? o.extra : []).slice(0, 6).flatMap(r => {
    const e = obj(r);
    const title = text(e?.title, 80);
    const rows = (Array.isArray(e?.rows) ? e.rows : []).slice(0, 20).flatMap(x => {
      const row = obj(x);
      const label = text(row?.label, 80), value = text(row?.value, 120);
      return label && value !== null ? [{ label, value }] : [];
    });
    return title && rows.length ? [{ title, rows }] : [];
  });
  const note = text(money.note, 300);
  const failedBills = parseFailedBills(o.failedBills, app);
  return {
    version: 1,
    app: app.key,
    generatedAt: isoDate(o.generatedAt) ?? new Date(0).toISOString(),
    adminUrl: safeAppUrl(o.adminUrl, app) ?? "",
    inbox,
    counts,
    customers: { paying: int(cust.paying), trial: int(cust.trial), total: int(cust.total), newThisMonth: int(cust.newThisMonth) },
    money: {
      recurringPence: typeof money.recurringPence === "number" && Number.isFinite(money.recurringPence) ? Math.round(money.recurringPence) : null,
      thisMonth: monthMoney(money.thisMonth),
      months,
      ...(note ? { note } : {}),
    },
    ...(extra.length ? { extra } : {}),
    ...(failedBills.length ? { failedBills } : {}),
  };
}

/** The feed's failed bills: only well-formed rows, newest first, max 20; links only to the app's own site. */
export function parseFailedBills(raw: unknown, app: AppDef): FailedBill[] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw.slice(0, 20) : []).flatMap(r => {
    const b = obj(r);
    const id = text(b?.id, 100), account = text(b?.account, 120), failedAt = isoDate(b?.failedAt);
    if (!b || !id || !account || !failedAt || typeof b.totalPence !== "number" || !Number.isFinite(b.totalPence) || seen.has(id)) return [];
    seen.add(id);
    return [{ id, account, accountId: text(b.accountId, 100) ?? "", period: text(b.period, 40) ?? "", totalPence: Math.round(b.totalPence), failedAt, url: safeAppUrl(b.url, app) ?? "" }];
  }).sort((a, b) => Date.parse(b.failedAt) - Date.parse(a.failedAt));
}

/** An app's health reply, or null if it isn't one. */
export function parseHealth(raw: unknown, app: AppDef): Health | null {
  const o = obj(raw);
  if (!o || typeof o.ok !== "boolean") return null;
  if (o.app !== undefined && o.app !== app.key) return null;
  const db = obj(o.db) ?? {};
  const checks = (Array.isArray(o.checks) ? o.checks.slice(0, 12) : []).flatMap(r => {
    const c = obj(r);
    const label = text(c?.label, 80);
    if (!c || !label || typeof c.ok !== "boolean") return [];
    const detail = text(c.detail, 200);
    return [{ label, ok: c.ok, ...(detail ? { detail } : {}) }];
  });
  const version = text(o.version, 60);
  return {
    ok: o.ok, app: app.key,
    ...(version ? { version } : {}),
    startedAt: isoDate(o.startedAt) ?? "",
    db: { ok: db.ok === true, ms: typeof db.ms === "number" && Number.isFinite(db.ms) ? Math.max(0, Math.round(db.ms)) : 0 },
    ...(checks.length ? { checks } : {}),
    ...(typeof o.errors24h === "number" && Number.isFinite(o.errors24h) ? { errors24h: Math.max(0, Math.round(o.errors24h)) } : {}),
  };
}

/** One app's health, or why it couldn't say. */
export type HealthResult = { key: AppKey; name: string; colour: string; checkedAt: string } & ({ ok: true; data: Health } | { ok: false; reason: string; building?: true });

/** Every app's failed bills as one list, newest first. */
export type MergedFailedBill = FailedBill & { app: AppKey; appName: string; colour: string };
export function mergeFailedBills(results: AppResult[]): MergedFailedBill[] {
  return results
    .flatMap(r => (r.ok ? (r.data.failedBills ?? []).map(b => ({ ...b, app: r.key, appName: r.name, colour: r.colour })) : []))
    .sort((a, b) => Date.parse(b.failedAt) - Date.parse(a.failedAt) || a.app.localeCompare(b.app));
}

// ── All the apps together ────────────────────────────────────────────────────────────────────────────────
/** One app's result: its overview, or why it isn't connected. */
export type AppResult = { key: AppKey; name: string; colour: string; fetchedAt: string } & ({ ok: true; data: Overview } | { ok: false; reason: string; building?: true });
/** A result for an app that's being built (never asked): shown as "Being built", left out of every total. */
export const isBuildingResult = (r: { ok: boolean; building?: true }): boolean => !r.ok && r.building === true;
export function buildingResult(app: AppDef, now = new Date()): AppResult {
  return { key: app.key, name: app.name, colour: app.colour, fetchedAt: now.toISOString(), ok: false, building: true, reason: BUILDING_NOTE };
}
export function buildingHealth(app: AppDef, now = new Date()): HealthResult {
  return { key: app.key, name: app.name, colour: app.colour, checkedAt: now.toISOString(), ok: false, building: true, reason: BUILDING_NOTE };
}
export type MergedInboxItem = InboxItem & { app: AppKey; appName: string; colour: string };
export type AppsTotals = { recurringPence: number; recurringPartial: boolean; paying: number; trial: number; waiting: number; connected: number; live: number };
export type AppsOverview = { generatedAt: string; apps: AppResult[]; inbox: MergedInboxItem[]; failedBills: MergedFailedBill[]; totals: AppsTotals };

/** Every connected app's inbox as one list, newest first. */
export function mergeInbox(results: AppResult[]): MergedInboxItem[] {
  return results
    .flatMap(r => (r.ok ? r.data.inbox.map(i => ({ ...i, app: r.key, appName: r.name, colour: r.colour })) : []))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.app.localeCompare(b.app));
}

/** The top tiles: recurring revenue (partial if an app couldn't say), paying customers, trials, items waiting.
 *  Apps being built aren't counted at all: `connected` of `live`. */
export function appsTotals(results: AppResult[]): AppsTotals {
  const live = results.filter(r => !isBuildingResult(r));
  const ok = live.flatMap(r => (r.ok ? [r.data] : []));
  return {
    recurringPence: ok.reduce((s, d) => s + (d.money.recurringPence ?? 0), 0),
    recurringPartial: ok.length < live.length || ok.some(d => d.money.recurringPence === null),
    paying: ok.reduce((s, d) => s + d.customers.paying, 0),
    trial: ok.reduce((s, d) => s + d.customers.trial, 0),
    waiting: ok.reduce((s, d) => s + d.inbox.length, 0),
    connected: ok.length,
    live: live.length,
  };
}

export function combine(results: AppResult[], now = new Date()): AppsOverview {
  return { generatedAt: now.toISOString(), apps: results, inbox: mergeInbox(results), failedBills: mergeFailedBills(results), totals: appsTotals(results) };
}

/** Bar heights (0–100) for the billed vs paid chart, against the app's biggest month. */
export function barScale(months: (MonthMoney & { month: string })[]): { month: string; billed: number; paid: number }[] {
  const top = Math.max(0, ...months.flatMap(m => [m.billedPence, m.paidPence]));
  const pc = (n: number) => (top > 0 && n > 0 ? Math.max(2, Math.round((n / top) * 100)) : 0);
  return months.map(m => ({ month: m.month, billed: pc(m.billedPence), paid: pc(m.paidPence) }));
}

/** "just now", "5 minutes ago", "3 hours ago", "yesterday", "2 days ago". */
export function ageText(iso: string, now: Date): string {
  const mins = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(mins) || mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
