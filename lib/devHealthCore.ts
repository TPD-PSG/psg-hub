// Apps development stage 9 (16 Dec 2026): health and renewals, the plain rules (no database). Up or down from a
// check, when to alert, uptime, incidents, deploys, renewals with 30-day reminders that never fall in a freeze week.
import { addDays, dayText } from "./devAppsCore.ts";

export const CHECK_EVERY_MS = 120_000; // every 2 minutes
export const CHECK_TIMEOUT_MS = 10_000;
export const FAILS_TO_ALERT = 2; // two failed checks in a row (2–4 minutes) before it counts as down
export const RENEWAL_DAYS = 30;
export const SSL_DAYS = 14;
export const CHECKED_STAGES = ["launching", "live"] as const;

export type HealthState = "up" | "down" | "unknown";
export type CheckResult = { ok: boolean; ms: number | null; error: string | null };

/** What a reply means: anything that answers below 500 is up (a sign-in page or redirect still counts). */
export function verdict(r: { status?: number | null; error?: string | null; ms?: number | null }): CheckResult {
  if (r.error) return { ok: false, ms: r.ms ?? null, error: r.error.slice(0, 200) };
  const s = r.status ?? 0;
  if (s >= 200 && s < 500) return { ok: true, ms: r.ms ?? null, error: null };
  return { ok: false, ms: r.ms ?? null, error: s ? `It answered ${s}` : "No answer" };
}

/** Plain words for a fetch failure. */
export function failText(e: unknown): string {
  const name = e instanceof Error ? e.name : "";
  const msg = e instanceof Error ? `${e.message} ${(e as { cause?: { code?: string } }).cause?.code ?? ""}` : String(e);
  if (name === "TimeoutError" || name === "AbortError") return `No answer within ${CHECK_TIMEOUT_MS / 1000} seconds`;
  if (/ENOTFOUND|EAI_AGAIN/.test(msg)) return "The address can't be found (DNS)";
  if (/ECONNREFUSED/.test(msg)) return "The server refused the connection";
  if (/CERT|SSL|TLS/i.test(msg)) return "Problem with its security certificate";
  return "Couldn't reach it";
}

export type HealthNow = { state: HealthState; fails: number; since: Date | null };
export type HealthStep = HealthNow & { event: null | "down" | "up" };

/** The next state after a check. Down needs FAILS_TO_ALERT failures in a row; one good answer brings it back up.
 *  The first answer after "unknown" sets the state quietly (no alert for an app that was never seen up). */
export function nextHealth(prev: HealthNow, r: CheckResult, now: Date): HealthStep {
  if (r.ok) {
    if (prev.state === "down") return { state: "up", fails: 0, since: now, event: "up" };
    return { state: "up", fails: 0, since: prev.state === "up" ? prev.since ?? now : now, event: null };
  }
  const fails = prev.fails + 1;
  if (fails >= FAILS_TO_ALERT && prev.state !== "down") return { state: "down", fails, since: now, event: "down" };
  return { ...prev, fails, event: null };
}

/** "3 minutes", "1 hour 20 minutes", "2 days 4 hours". */
export function lengthText(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.floor(m / 60), mm = m % 60;
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"}${mm ? ` ${mm} minute${mm === 1 ? "" : "s"}` : ""}`;
  const d = Math.floor(h / 24), hh = h % 24;
  return `${d} days${hh ? ` ${hh} hour${hh === 1 ? "" : "s"}` : ""}`;
}

/** Uptime over some days, as a percentage to 2 places (null when nothing was checked). */
export function uptimePct(days: { checks: number; fails: number }[]): number | null {
  const checks = days.reduce((n, d) => n + d.checks, 0);
  if (!checks) return null;
  const fails = days.reduce((n, d) => n + d.fails, 0);
  return Math.floor(((checks - fails) / checks) * 10000) / 100;
}

/** One square per day for the status page: grey = not checked, green = all good, amber = some failed, red = mostly down. */
export function dayBars(days: { day: string; checks: number; fails: number }[], today: string, count = 90): { day: string; level: "none" | "good" | "some" | "down"; pct: number | null }[] {
  const by = new Map(days.map(d => [d.day, d]));
  return Array.from({ length: count }, (_, i) => {
    const day = addDays(today, i - count + 1);
    const d = by.get(day);
    if (!d || !d.checks) return { day, level: "none" as const, pct: null };
    const pct = uptimePct([d])!;
    return { day, level: d.fails === 0 ? "good" as const : pct >= 90 ? "some" as const : "down" as const, pct };
  });
}

/** A check address: http(s) with a real host name. No IP addresses or local names, so it can't be turned on the
 *  Hub's own network. */
export function checkUrlProblem(v: string): string | null {
  let u: URL;
  try { u = new URL(v); } catch { return "Give a full web address, e.g. https://ticketnest.uk"; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "The address should start https://";
  if (u.username || u.password) return "The address can't hold a password";
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".localhost")) return "Use the app's public web address";
  return null;
}

// ── Incidents and deploys ────────────────────────────────────────────────────────────────────────────────
export type IncidentView = { id: number; appId: number; appKey: string; appName: string; title: string; startedAt: string; endedAt: string | null; cause: string | null; fix: string | null; auto: boolean; public: boolean; addedBy: string | null };
export type DeployView = { id: number; env: "live" | "test"; version: string; deployedOn: string; note: string | null; addedBy: string | null };

export type IncidentPatch = Partial<{ title: string; startedAt: Date; endedAt: Date | null; cause: string | null; fix: string | null; public: boolean }>;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const when = (v: unknown): Date | null | undefined => {
  if (v === null || v === "") return null;
  if (typeof v !== "string") return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

export function parseIncident(b: Record<string, unknown>, creating: boolean): { patch: IncidentPatch } | { error: string } {
  const patch: IncidentPatch = {};
  if ("title" in b || creating) { const t = text(b.title, 200); if (!t) return { error: "Say what went wrong" }; patch.title = t; }
  if ("startedAt" in b || creating) { const d = creating && !b.startedAt ? new Date() : when(b.startedAt); if (!d) return { error: "When did it start?" }; patch.startedAt = d; }
  if ("endedAt" in b) { const d = when(b.endedAt); if (d === undefined) return { error: "When did it end?" }; patch.endedAt = d; }
  if ("cause" in b) patch.cause = text(b.cause, 2000);
  if ("fix" in b) patch.fix = text(b.fix, 2000);
  if ("public" in b) patch.public = b.public === true || b.public === "true";
  if (patch.endedAt && patch.startedAt && patch.endedAt < patch.startedAt) return { error: "It can't end before it started" };
  return { patch };
}

export type DeployPatch = Partial<{ env: "live" | "test"; version: string; deployedOn: string; note: string | null }>;
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;

export function parseDeploy(b: Record<string, unknown>, creating: boolean, today: string): { patch: DeployPatch } | { error: string } {
  const patch: DeployPatch = {};
  if ("env" in b || creating) patch.env = b.env === "test" ? "test" : "live";
  if ("version" in b || creating) { const v = text(b.version, 60); if (!v) return { error: "Give the version (or commit)" }; patch.version = v; }
  if ("deployedOn" in b || creating) { const d = b.deployedOn ? b.deployedOn : today; if (!isDay(d)) return { error: "Give the date it went out" }; patch.deployedOn = d; }
  if ("note" in b) patch.note = text(b.note, 1000);
  return { patch };
}

/** The version on live and on test now: the latest of each. */
export function currentVersions(list: DeployView[]): { live: DeployView | null; test: DeployView | null } {
  const latest = (env: "live" | "test") => list.filter(d => d.env === env).sort((a, b) => (a.deployedOn === b.deployedOn ? b.id - a.id : a.deployedOn < b.deployedOn ? 1 : -1))[0] ?? null;
  return { live: latest("live"), test: latest("test") };
}

// ── Renewals ─────────────────────────────────────────────────────────────────────────────────────────────
export const RENEWAL_KINDS = [
  { key: "domain", label: "Domain" },
  { key: "ssl", label: "Security certificate" },
  { key: "key", label: "API key to rotate" },
  { key: "backup", label: "Backup restore test" },
  { key: "packages", label: "Package updates" },
  { key: "account", label: "Developer account" },
  { key: "other", label: "Other" },
] as const;
export type RenewalKind = (typeof RENEWAL_KINDS)[number]["key"];
export const renewalKindLabel = (k: string) => RENEWAL_KINDS.find(x => x.key === k)?.label ?? "Other";
const OWN_KINDS = ["ssl", "key", "backup", "packages", "account", "other"];

/** One thing to renew, from a renewal row, a domain or the live site's certificate. */
export type RenewalView = {
  key: string; // "r:12", "d:ticketnest.uk", "s:psg-hub"
  source: "renewal" | "domain" | "ssl";
  id: number | null; appKey: string | null; appName: string | null;
  kind: RenewalKind; name: string; dueOn: string; everyMonths: number | null; autoRenew: boolean; note: string | null;
  lastDoneOn: string | null; lastDoneBy: string | null;
};
export type Freeze = { startsOn: string; endsOn: string; title: string };
export type RenewalDue = RenewalView & { doBy: string; freeze: Freeze | null; daysLeft: number; late: boolean; soon: boolean };

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400e3);

/** When it must really be done by: the due date, or the day before a freeze it falls in, so nothing lapses in a
 *  freeze week. Then whether it's late or within RENEWAL_DAYS. */
export function renewalDue(r: RenewalView, freezes: Freeze[], today: string): RenewalDue {
  let doBy = r.dueOn, freeze: Freeze | null = null;
  // A freeze that covers the date (or a run of freezes back to back) moves it to the day before the first one
  for (let i = 0; i < 5; i++) {
    const f = freezes.find(x => x.startsOn <= doBy && x.endsOn >= doBy);
    if (!f) break;
    freeze = freeze ?? f;
    doBy = addDays(f.startsOn, -1);
  }
  const daysLeft = daysBetween(today, doBy);
  // Certificates renew themselves about 30 days out (Railway, DigitalOcean), so they only count as soon from 14 days
  return { ...r, doBy, freeze, daysLeft, late: daysLeft < 0, soon: daysLeft <= (r.kind === "ssl" && r.source === "ssl" ? SSL_DAYS : RENEWAL_DAYS) };
}

export function dueText(r: RenewalDue): string {
  const left = r.late ? `${-r.daysLeft} day${r.daysLeft === -1 ? "" : "s"} late` : r.daysLeft === 0 ? "today" : `in ${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"}`;
  const freeze = r.freeze ? ` (due ${dayText(r.dueOn)}, in the ${r.freeze.title} freeze)` : "";
  return `${r.late ? "Was due" : "Due"} ${dayText(r.doBy, true)}${freeze}: ${left}`;
}

/** The next date for a repeating one: the old due date moved on by its months (from the date done, if that's later). */
export function nextDue(dueOn: string, everyMonths: number, doneOn: string): string {
  const from = doneOn > dueOn ? doneOn : dueOn;
  const d = new Date(`${from}T12:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + everyMonths);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

export type RenewalPatch = Partial<{ appId: number | null; kind: RenewalKind; name: string; dueOn: string; everyMonths: number | null; note: string | null }>;
export function parseRenewal(b: Record<string, unknown>, creating: boolean): { patch: RenewalPatch } | { error: string } {
  const patch: RenewalPatch = {};
  if ("kind" in b || creating) patch.kind = (OWN_KINDS.includes(String(b.kind)) ? b.kind : "other") as RenewalKind;
  if ("name" in b || creating) { const t = text(b.name, 200); if (!t) return { error: "Say what needs renewing" }; patch.name = t; }
  if ("dueOn" in b || creating) { if (!isDay(b.dueOn)) return { error: "Give the date it's due" }; patch.dueOn = b.dueOn; }
  if ("everyMonths" in b) {
    const n = b.everyMonths === null || b.everyMonths === "" ? null : Number(b.everyMonths);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 60)) return { error: "Repeats every 1 to 60 months, or never" };
    patch.everyMonths = n;
  }
  if ("note" in b) patch.note = text(b.note, 1000);
  return { patch };
}

/** The renewals to show, soonest first, done ones (with no repeat) left out by the caller. */
export function sortDue(list: RenewalDue[]): RenewalDue[] {
  return [...list].sort((a, b) => (a.doBy === b.doBy ? a.name.localeCompare(b.name) : a.doBy < b.doBy ? -1 : 1));
}

// ── What the pages get ───────────────────────────────────────────────────────────────────────────────────
export type AppHealthView = {
  key: string; name: string; stage: string; colour: string | null; iconUrl: string | null; initials: string | null;
  url: string | null; checkUrl: string | null; checkOn: boolean; checked: boolean; statusPage: boolean;
  state: HealthState; since: string | null; checkedAt: string | null; ms: number | null; error: string | null; fails: number;
  sslExpiresOn: string | null; uptime30: number | null; openIncident: IncidentView | null;
};
export type HealthTabView = {
  health: AppHealthView; rollback: string | null; incidents: IncidentView[]; deploys: DeployView[];
  renewals: RenewalDue[]; days: { day: string; checks: number; fails: number }[];
};
export type UpkeepView = { apps: AppHealthView[]; incidents: IncidentView[]; renewals: RenewalDue[]; freezes: Freeze[] };

/** Short words for the state. */
export function stateText(h: Pick<AppHealthView, "state" | "since" | "checked" | "checkOn">, now: Date): string {
  if (!h.checked) return h.checkOn ? "Not checked (no address)" : "Checks off";
  if (h.state === "unknown") return "Not checked yet";
  const since = h.since ? lengthText(now.getTime() - new Date(h.since).getTime()) : null;
  return h.state === "up" ? `Up${since ? ` for ${since}` : ""}` : `Down${since ? ` for ${since}` : ""}`;
}

/** The Teams / Hub alert words. */
export function alertText(app: { name: string }, event: "down" | "up", detail: { error?: string | null; downFor?: number | null; url: string }): { title: string; body: string } {
  if (event === "down") return { title: `${app.name} is down`, body: `${detail.url} isn't answering: ${detail.error ?? "no answer"}. The Hub checks every 2 minutes and will say when it's back.` };
  return { title: `${app.name} is back up`, body: `${detail.url} is answering again${detail.downFor ? ` after ${lengthText(detail.downFor)}` : ""}. Add the cause and fix on its Health tab.` };
}
