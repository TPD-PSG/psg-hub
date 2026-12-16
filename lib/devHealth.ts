// Apps development stage 9 (16 Dec 2026), server side: health and renewals. Every 2 minutes (live server only,
// instrumentation.ts) each launching or live app's address is asked for a page; two failures in a row = down: an
// incident opens and everyone who can act in the apps is told (Hub, email, Teams), and the Teams channels with
// "A PSG app stops answering" ticked get it too. Back up = the incident closes and they're told again. Renewals
// (with domains and the live sites' certificates) go into Waiting on you 30 days ahead, never due in a freeze week.
// Who may look or change is checked by the caller (lib/appsFeed.ts requireApps).
import tls from "node:tls";
import { prisma } from "@/lib/prisma";
import { londonToday } from "@/lib/today";
import type { DevActor } from "@/lib/devApps";
import {
  CHECKED_STAGES, CHECK_TIMEOUT_MS, alertText, failText, nextHealth, renewalDue, renewalKindLabel, sortDue, uptimePct, verdict, nextDue, dueText,
  type AppHealthView, type CheckResult, type DeployPatch, type DeployView, type Freeze, type HealthState, type HealthTabView, type IncidentPatch,
  type IncidentView, type RenewalDue, type RenewalKind, type RenewalPatch, type RenewalView, type UpkeepView,
} from "@/lib/devHealthCore";
import { addDays } from "@/lib/devAppsCore";

const log = (appId: number | null, by: DevActor, detail: string) =>
  prisma.devAppLog.create({ data: { appId, userId: by.id, userName: by.name, source: by.source ?? "hub", action: "health", detail: detail.slice(0, 1000) } });

const APP_SELECT = {
  id: true, key: true, name: true, stage: true, colour: true, iconUrl: true, initials: true, liveUrl: true, checkUrl: true, checkOn: true, statusPage: true,
  healthState: true, healthSince: true, healthCheckedAt: true, healthMs: true, healthError: true, healthFails: true, sslExpiresOn: true, sslCheckedAt: true, rollback: true,
} as const;
type AppRow = { id: number; key: string; name: string; stage: string; colour: string | null; iconUrl: string | null; initials: string | null; liveUrl: string | null; checkUrl: string | null; checkOn: boolean; statusPage: boolean; healthState: string; healthSince: Date | null; healthCheckedAt: Date | null; healthMs: number | null; healthError: string | null; healthFails: number; sslExpiresOn: string | null; sslCheckedAt: Date | null; rollback: string | null };

/** The address checked: its own check address, else the live link. Only launching and live apps are checked. */
export const addressOf = (a: Pick<AppRow, "checkUrl" | "liveUrl">) => a.checkUrl || a.liveUrl || null;
const isChecked = (a: Pick<AppRow, "stage" | "checkOn" | "checkUrl" | "liveUrl">) => a.checkOn && (CHECKED_STAGES as readonly string[]).includes(a.stage) && !!addressOf(a);

type IncidentRow = { id: number; appId: number; title: string; startedAt: Date; endedAt: Date | null; cause: string | null; fix: string | null; auto: boolean; public: boolean; addedBy: string | null; app: { key: string; name: string } };
const toIncident = (r: IncidentRow): IncidentView => ({
  id: r.id, appId: r.appId, appKey: r.app.key, appName: r.app.name, title: r.title, startedAt: r.startedAt.toISOString(), endedAt: r.endedAt?.toISOString() ?? null,
  cause: r.cause, fix: r.fix, auto: r.auto, public: r.public, addedBy: r.addedBy,
});
const INCIDENT_INCLUDE = { app: { select: { key: true, name: true } } } as const;
const toDeploy = (r: { id: number; env: string; version: string; deployedOn: string; note: string | null; addedBy: string | null }): DeployView =>
  ({ id: r.id, env: r.env === "test" ? "test" : "live", version: r.version, deployedOn: r.deployedOn, note: r.note, addedBy: r.addedBy });

async function healthViews(apps: AppRow[], today = londonToday()): Promise<AppHealthView[]> {
  const ids = apps.map(a => a.id);
  const [days, open] = await Promise.all([
    prisma.devHealthDay.findMany({ where: { appId: { in: ids }, day: { gte: addDays(today, -29) } }, select: { appId: true, checks: true, fails: true } }),
    prisma.devIncident.findMany({ where: { appId: { in: ids }, endedAt: null }, include: INCIDENT_INCLUDE, orderBy: { startedAt: "desc" } }),
  ]);
  return apps.map(a => ({
    key: a.key, name: a.name, stage: a.stage, colour: a.colour, iconUrl: a.iconUrl, initials: a.initials,
    url: a.liveUrl, checkUrl: a.checkUrl, checkOn: a.checkOn, checked: isChecked(a), statusPage: a.statusPage,
    state: (["up", "down"].includes(a.healthState) ? a.healthState : "unknown") as HealthState, since: a.healthSince?.toISOString() ?? null,
    checkedAt: a.healthCheckedAt?.toISOString() ?? null, ms: a.healthMs, error: a.healthError, fails: a.healthFails,
    sslExpiresOn: a.sslExpiresOn, uptime30: uptimePct(days.filter(d => d.appId === a.id)),
    openIncident: (() => { const i = open.find(x => x.appId === a.id); return i ? toIncident(i) : null; })(),
  }));
}

// ── The checks ───────────────────────────────────────────────────────────────────────────────────────────
/** Ask the address for a page. A redirect counts as an answer (it isn't followed). */
async function ask(url: string): Promise<CheckResult> {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { method: "GET", redirect: "manual", cache: "no-store", headers: { "user-agent": "PSG Hub uptime check", accept: "text/html,*/*" }, signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    void res.body?.cancel().catch(() => {});
    return verdict({ status: res.status, ms: Date.now() - t0 });
  } catch (e) {
    return verdict({ error: failText(e), ms: null });
  }
}

/** The day the live site's certificate runs out, or null. */
function certExpiry(url: string): Promise<string | null> {
  return new Promise(resolve => {
    let u: URL;
    try { u = new URL(url); } catch { return resolve(null); }
    if (u.protocol !== "https:") return resolve(null);
    const s = tls.connect({ host: u.hostname, port: Number(u.port) || 443, servername: u.hostname, timeout: CHECK_TIMEOUT_MS }, () => {
      const c = s.getPeerCertificate();
      s.end();
      const d = c?.valid_to ? new Date(c.valid_to) : null;
      resolve(d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : null);
    });
    s.on("error", () => resolve(null));
    s.on("timeout", () => { s.destroy(); resolve(null); });
  });
}

/** Tell the people who can act in the apps (and the ticked Teams channels). Only the live Hub sends anything
 *  outside the Hub: locally and in tests it's a Hub notification only. */
async function tell(app: { key: string; name: string }, words: { title: string; body: string }) {
  const { appsViewers, appsHome } = await import("@/lib/appsAlerts");
  const { canManageApps } = await import("@/lib/permissions");
  const ids = (await prisma.user.findMany({ where: { id: { in: (await appsViewers()).map(p => p.id) } }, select: { id: true, role: true, permissions: true } }))
    .filter(u => canManageApps(u.role, u.permissions)).map(u => u.id);
  const link = `${await appsHome()}/apps/app/${app.key}?tab=health`;
  if (process.env.NODE_ENV !== "production") {
    if (ids.length) await prisma.notification.createMany({ data: ids.map(userId => ({ userId, kind: "app_down", title: words.title.slice(0, 200), body: words.body.slice(0, 1000), link })) });
    return ids.length;
  }
  const { deliver } = await import("@/lib/notifyPrefs");
  if (ids.length) await deliver(ids.map(userId => ({ userId, kind: "app_down" as const, title: words.title, body: words.body, link })));
  else { const { postToChannels } = await import("@/lib/teams"); await postToChannels([{ kind: "app_down", title: words.title, body: words.body, link }]); }
  return ids.length;
}

/** Check one app now and record it. Returns what happened. */
async function checkApp(a: AppRow, now: Date, withCert: boolean): Promise<{ key: string; ok: boolean; event: null | "down" | "up" }> {
  const url = addressOf(a)!;
  const r = await ask(url);
  const step = nextHealth({ state: (["up", "down"].includes(a.healthState) ? a.healthState : "unknown") as HealthState, fails: a.healthFails, since: a.healthSince }, r, now);
  const day = londonToday(now);
  await prisma.devHealthDay.upsert({
    where: { appId_day: { appId: a.id, day } },
    update: { checks: { increment: 1 }, fails: { increment: r.ok ? 0 : 1 }, totalMs: { increment: r.ms ?? 0 } },
    create: { appId: a.id, day, checks: 1, fails: r.ok ? 0 : 1, totalMs: r.ms ?? 0 },
  });
  const cert = withCert && (!a.sslCheckedAt || now.getTime() - a.sslCheckedAt.getTime() > 20 * 3600e3) ? await certExpiry(a.liveUrl || url) : undefined;
  // Claim the change: only the run that moves it from the old state records the event (two ticks never alert twice)
  const moved = await prisma.devApp.updateMany({
    where: { id: a.id, healthState: a.healthState },
    data: {
      healthState: step.state, healthFails: step.fails, healthSince: step.since, healthCheckedAt: now, healthMs: r.ms, healthError: r.error,
      ...(cert !== undefined ? { sslCheckedAt: now, ...(cert ? { sslExpiresOn: cert } : {}) } : {}),
    },
  });
  if (!moved.count || !step.event) return { key: a.key, ok: r.ok, event: null };
  if (step.event === "down") {
    await prisma.devIncident.create({ data: { appId: a.id, title: "Not answering", startedAt: now, auto: true, cause: r.error, addedBy: "Hub check" } });
    await prisma.devAppLog.create({ data: { appId: a.id, userName: "Hub check", source: "hub", action: "health", detail: `Down: ${r.error ?? "no answer"}` } });
    await tell(a, alertText(a, "down", { error: r.error, url }));
  } else {
    const downFor = a.healthSince ? now.getTime() - a.healthSince.getTime() : null;
    await prisma.devIncident.updateMany({ where: { appId: a.id, endedAt: null, auto: true }, data: { endedAt: now } });
    await prisma.devAppLog.create({ data: { appId: a.id, userName: "Hub check", source: "hub", action: "health", detail: "Back up" } });
    await tell(a, alertText(a, "up", { downFor, url }));
  }
  return { key: a.key, ok: r.ok, event: step.event };
}

let running = false;
/** Check every launching or live app (the 2-minute job), or just one (Check now). */
export async function runHealthChecks(opts: { key?: string; now?: Date; withCert?: boolean } = {}) {
  if (!opts.key) { if (running) return []; running = true; }
  try {
    const apps = (await prisma.devApp.findMany({ where: opts.key ? { key: opts.key } : { stage: { in: [...CHECKED_STAGES] } }, select: APP_SELECT })).filter(isChecked);
    const now = opts.now ?? new Date();
    return await Promise.all(apps.map(a => checkApp(a, now, opts.withCert ?? true).catch(e => { console.error("[app health]", a.key, e instanceof Error ? e.message : e); return { key: a.key, ok: false, event: null }; })));
  } finally { if (!opts.key) running = false; }
}

/** Keep the daily counts for 400 days. */
export async function pruneHealthDays(today = londonToday()) {
  await prisma.devHealthDay.deleteMany({ where: { day: { lt: addDays(today, -400) } } });
}

// ── Pages ────────────────────────────────────────────────────────────────────────────────────────────────
export async function activeFreezes(today = londonToday()): Promise<Freeze[]> {
  const rows = await prisma.hubNotice.findMany({ where: { freeze: true, cancelledAt: null, endsOn: { gte: today } }, select: { startsOn: true, endsOn: true, title: true }, orderBy: { startsOn: "asc" } });
  return rows;
}

/** Everything due: renewal rows (not done), domains with a date, live sites' certificates. */
export async function allRenewals(opts: { appId?: number; today?: string } = {}): Promise<RenewalDue[]> {
  const today = opts.today ?? londonToday();
  const [rows, domains, certs, freezes] = await Promise.all([
    prisma.devRenewal.findMany({ where: opts.appId ? { appId: opts.appId } : {}, include: { app: { select: { key: true, name: true } } } }),
    prisma.devDomain.findMany({ where: { renewsOn: { not: null }, ...(opts.appId ? { appId: opts.appId } : {}) }, include: { app: { select: { key: true, name: true } } } }),
    prisma.devApp.findMany({ where: { sslExpiresOn: { not: null }, stage: { in: [...CHECKED_STAGES] }, ...(opts.appId ? { id: opts.appId } : {}) }, select: { key: true, name: true, liveUrl: true, checkUrl: true, sslExpiresOn: true } }),
    activeFreezes(today),
  ]);
  const list: RenewalView[] = [
    ...rows.filter(r => r.everyMonths || !r.lastDoneOn).map(r => ({
      key: `r:${r.id}`, source: "renewal" as const, id: r.id, appKey: r.app?.key ?? null, appName: r.app?.name ?? null, kind: r.kind as RenewalKind, name: r.name, dueOn: r.dueOn,
      everyMonths: r.everyMonths, autoRenew: false, note: r.note, lastDoneOn: r.lastDoneOn, lastDoneBy: r.lastDoneBy,
    })),
    ...domains.map(d => ({
      key: `d:${d.name}`, source: "domain" as const, id: d.id, appKey: d.app.key, appName: d.app.name, kind: "domain" as const, name: d.name, dueOn: d.renewsOn!,
      everyMonths: 12, autoRenew: d.autoRenew, note: [d.registrar, d.autoRenew ? "renews itself" : "renew by hand"].filter(Boolean).join(" · "), lastDoneOn: null, lastDoneBy: null,
    })),
    ...certs.map(c => ({
      key: `s:${c.key}`, source: "ssl" as const, id: null, appKey: c.key, appName: c.name, kind: "ssl" as const, name: `${(() => { try { return new URL(c.liveUrl || c.checkUrl || "").hostname; } catch { return c.name; } })()} certificate`,
      dueOn: c.sslExpiresOn!, everyMonths: null, autoRenew: true, note: "Read from the live site; the host renews it", lastDoneOn: null, lastDoneBy: null,
    })),
  ];
  return sortDue(list.map(r => renewalDue(r, freezes, today)));
}

export async function healthTab(appId: number): Promise<HealthTabView> {
  const today = londonToday();
  const app = await prisma.devApp.findUniqueOrThrow({ where: { id: appId }, select: APP_SELECT });
  const [[health], incidents, deploys, renewals, days] = await Promise.all([
    healthViews([app], today),
    prisma.devIncident.findMany({ where: { appId }, include: INCIDENT_INCLUDE, orderBy: { startedAt: "desc" }, take: 100 }),
    prisma.devDeploy.findMany({ where: { appId }, orderBy: [{ deployedOn: "desc" }, { id: "desc" }], take: 100 }),
    allRenewals({ appId, today }),
    prisma.devHealthDay.findMany({ where: { appId, day: { gte: addDays(today, -89) } }, select: { day: true, checks: true, fails: true } }),
  ]);
  return { health, rollback: app.rollback, incidents: incidents.map(toIncident), deploys: deploys.map(toDeploy), renewals, days };
}

export async function upkeepView(): Promise<UpkeepView> {
  const today = londonToday();
  const apps = await prisma.devApp.findMany({ where: { stage: { in: [...CHECKED_STAGES] } }, select: APP_SELECT, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const [views, incidents, renewals, freezes] = await Promise.all([
    healthViews(apps, today),
    prisma.devIncident.findMany({ where: { OR: [{ endedAt: null }, { startedAt: { gte: new Date(Date.now() - 30 * 86400e3) } }] }, include: INCIDENT_INCLUDE, orderBy: { startedAt: "desc" }, take: 50 }),
    allRenewals({ today }),
    activeFreezes(today),
  ]);
  return { apps: views, incidents: incidents.map(toIncident), renewals, freezes };
}

/** For Waiting on you (lib/renewalAlerts.ts): renewals due within 30 days (or late), for people who can act in the apps. */
export async function appRenewalAlerts(now = new Date()): Promise<{ key: string; version: string; href: string; text: string; at: string; late: boolean }[]> {
  const { appsHome } = await import("@/lib/appsAlerts");
  const due = (await allRenewals({ today: londonToday(now) })).filter(r => r.soon);
  if (!due.length) return [];
  const home = await appsHome();
  return due.map(r => ({
    key: `apprenewal:${r.key}`, version: r.doBy, href: `${home}/apps/upkeep`, late: r.late, at: `${r.doBy}T09:00:00.000Z`,
    text: `${renewalKindLabel(r.kind)}${r.appName ? ` (${r.appName})` : ""}: ${r.name}. ${dueText(r)}`,
  }));
}

/** The public status page: only apps with it switched on; no error details. */
export async function publicStatus(key: string) {
  const today = londonToday();
  const app = await prisma.devApp.findUnique({ where: { key }, select: { ...APP_SELECT, tagline: true } });
  if (!app || !app.statusPage) return null;
  const [days, incidents] = await Promise.all([
    prisma.devHealthDay.findMany({ where: { appId: app.id, day: { gte: addDays(today, -89) } }, select: { day: true, checks: true, fails: true } }),
    prisma.devIncident.findMany({ where: { appId: app.id, public: true, startedAt: { gte: new Date(Date.now() - 90 * 86400e3) } }, orderBy: { startedAt: "desc" }, take: 30, select: { id: true, title: true, startedAt: true, endedAt: true, fix: true } }),
  ]);
  const checked = isChecked(app);
  return {
    key: app.key, name: app.name, colour: app.colour, iconUrl: app.iconUrl, initials: app.initials, url: app.liveUrl,
    state: (checked ? (["up", "down"].includes(app.healthState) ? app.healthState : "unknown") : "unknown") as HealthState,
    since: app.healthSince?.toISOString() ?? null, checkedAt: app.healthCheckedAt?.toISOString() ?? null, today, days,
    incidents: incidents.map(i => ({ id: i.id, title: i.title, startedAt: i.startedAt.toISOString(), endedAt: i.endedAt?.toISOString() ?? null, fix: i.fix })),
  };
}

// ── Changes ──────────────────────────────────────────────────────────────────────────────────────────────
export type HealthSettings = Partial<{ checkUrl: string | null; checkOn: boolean; statusPage: boolean; rollback: string | null }>;
export async function saveHealthSettings(appId: number, s: HealthSettings, by: DevActor) {
  await prisma.devApp.update({ where: { id: appId }, data: { ...s, ...("checkUrl" in s ? { healthState: "unknown", healthFails: 0, healthSince: null } : {}) } });
  const words = [
    "checkUrl" in s ? `check address ${s.checkUrl ?? "the live link"}` : null,
    "checkOn" in s ? `checks ${s.checkOn ? "on" : "off"}` : null,
    "statusPage" in s ? `public status page ${s.statusPage ? "on" : "off"}` : null,
    "rollback" in s ? "how to roll back" : null,
  ].filter(Boolean);
  if (words.length) await log(appId, by, `Health: ${words.join(", ")}`);
}

export async function addIncident(appId: number, p: IncidentPatch, by: DevActor): Promise<IncidentView> {
  const r = await prisma.devIncident.create({ data: { appId, title: p.title!, startedAt: p.startedAt!, endedAt: p.endedAt ?? null, cause: p.cause ?? null, fix: p.fix ?? null, public: p.public ?? true, addedBy: by.name }, include: INCIDENT_INCLUDE });
  await log(appId, by, `Incident: added "${r.title}"`);
  return toIncident(r);
}
export async function updateIncident(id: number, appId: number, p: IncidentPatch, by: DevActor): Promise<IncidentView | { error: string } | null> {
  const old = await prisma.devIncident.findFirst({ where: { id, appId } });
  if (!old) return null;
  const start = p.startedAt ?? old.startedAt, end = "endedAt" in p ? p.endedAt : old.endedAt;
  if (end && end < start) return { error: "It can't end before it started" };
  const r = await prisma.devIncident.update({ where: { id }, data: p, include: INCIDENT_INCLUDE });
  await log(appId, by, `Incident: changed "${r.title}"${"endedAt" in p && p.endedAt && !old.endedAt ? " (ended)" : ""}`);
  return toIncident(r);
}
export async function deleteIncident(id: number, appId: number, by: DevActor) {
  const old = await prisma.devIncident.findFirst({ where: { id, appId } });
  if (!old) return false;
  await prisma.devIncident.delete({ where: { id } });
  await log(appId, by, `Incident: removed "${old.title}"`);
  return true;
}

export async function addDeploy(appId: number, p: DeployPatch, by: DevActor): Promise<DeployView> {
  const r = await prisma.devDeploy.create({ data: { appId, env: p.env ?? "live", version: p.version!, deployedOn: p.deployedOn!, note: p.note ?? null, addedBy: by.name } });
  await log(appId, by, `Deploy: ${r.version} on ${r.env === "test" ? "test" : "live"} (${r.deployedOn})`);
  return toDeploy(r);
}
export async function updateDeploy(id: number, appId: number, p: DeployPatch, by: DevActor) {
  const old = await prisma.devDeploy.findFirst({ where: { id, appId } });
  if (!old) return null;
  const r = await prisma.devDeploy.update({ where: { id }, data: p });
  await log(appId, by, `Deploy: changed ${r.version}`);
  return toDeploy(r);
}
export async function deleteDeploy(id: number, appId: number, by: DevActor) {
  const old = await prisma.devDeploy.findFirst({ where: { id, appId } });
  if (!old) return false;
  await prisma.devDeploy.delete({ where: { id } });
  await log(appId, by, `Deploy: removed ${old.version}`);
  return true;
}

export async function addRenewal(p: RenewalPatch, by: DevActor) {
  const r = await prisma.devRenewal.create({ data: { appId: p.appId ?? null, kind: p.kind ?? "other", name: p.name!, dueOn: p.dueOn!, everyMonths: p.everyMonths ?? null, note: p.note ?? null } });
  await log(r.appId, by, `Renewal: added "${r.name}" due ${r.dueOn}`);
  return r;
}
export async function updateRenewal(id: number, p: RenewalPatch, by: DevActor) {
  const old = await prisma.devRenewal.findUnique({ where: { id } });
  if (!old) return null;
  const r = await prisma.devRenewal.update({ where: { id }, data: p });
  await log(r.appId, by, `Renewal: changed "${r.name}"`);
  return r;
}
export async function deleteRenewal(id: number, by: DevActor) {
  const old = await prisma.devRenewal.findUnique({ where: { id } });
  if (!old) return false;
  await prisma.devRenewal.delete({ where: { id } });
  await log(old.appId, by, `Renewal: removed "${old.name}"`);
  return true;
}
/** Mark one done: a repeating one moves to its next date; a one-off drops off the list. */
export async function renewalDone(id: number, by: DevActor, today = londonToday()) {
  const old = await prisma.devRenewal.findUnique({ where: { id } });
  if (!old) return null;
  const r = await prisma.devRenewal.update({ where: { id }, data: { lastDoneOn: today, lastDoneBy: by.name, ...(old.everyMonths ? { dueOn: nextDue(old.dueOn, old.everyMonths, today) } : {}) } });
  await log(r.appId, by, `Renewal: "${r.name}" done${old.everyMonths ? `, next due ${r.dueOn}` : ""}`);
  return r;
}
/** A domain renewed: its new date. */
export async function domainRenewed(name: string, renewsOn: string, by: DevActor) {
  const d = await prisma.devDomain.findUnique({ where: { name } });
  if (!d) return null;
  const r = await prisma.devDomain.update({ where: { name }, data: { renewsOn } });
  await log(d.appId, by, `Domain ${name}: renewed, next ${renewsOn}`);
  return r;
}
