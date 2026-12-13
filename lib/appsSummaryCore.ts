// The Apps summary email (13 Dec 2026): a daily (weekdays 07:30 London) and weekly (Mondays) email to each Apps
// viewer who opts in: new sign-ups, items waiting by app, failed payments, money billed and paid this month, and
// any app down. This file is the plain part: who gets which by default, when one is due, and building the email
// from the overview and health. No fetching, no sending. Browser-safe and importable by the tests.
import { isBuildingResult, type AppsOverview, type HealthResult, type MergedFailedBill } from "./appsFeedCore.ts";

export type SummaryPrefs = { daily: boolean; weekly: boolean };
/** Off unless chosen, except admins, who get the daily one until they turn it off. */
export const defaultPrefs = (role: string): SummaryPrefs => ({ daily: role === "admin", weekly: false });

export function parsePrefs(raw: string | null | undefined, role: string): SummaryPrefs {
  try {
    const o = raw ? JSON.parse(raw) : null;
    if (o && typeof o === "object") return { daily: o.daily === true, weekly: o.weekly === true };
  } catch { /* the default */ }
  return defaultPrefs(role);
}

/** London's date, weekday (0 Sunday) and minutes since midnight for a moment. */
export function londonClock(now: Date): { date: string; weekday: number; minutes: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(now).map(p => [p.type, p.value]));
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

export const SEND_AT_MINUTES = 7 * 60 + 30;

/** Which emails are due now, given the London dates they were last sent. Daily on weekdays, weekly on Mondays,
 *  both from 07:30 London, once a day (a restart later that morning doesn't send them again). */
export function dueNow(now: Date, last: { daily?: string | null; weekly?: string | null }): { daily: boolean; weekly: boolean } {
  const c = londonClock(now);
  const time = c.minutes >= SEND_AT_MINUTES;
  return {
    daily: time && c.weekday >= 1 && c.weekday <= 5 && last.daily !== c.date,
    weekly: time && c.weekday === 1 && last.weekly !== c.date,
  };
}

export type SummaryApp = { name: string; colour: string; connected: boolean; building?: boolean; reason?: string; waiting: number; signups: number; billedPence: number; paidPence: number; down: boolean; downWhy?: string };
export type Summary = { kind: "daily" | "weekly"; since: string; apps: SummaryApp[]; newSignups: { app: string; title: string; from?: string; createdAt: string }[]; failed: MergedFailedBill[]; waiting: number; billedPence: number; paidPence: number; down: string[] };

/** What goes in the email: sign-ups since the last day (or week), what's waiting by app, failed payments in that
 *  time, this month's billed and paid, and any app down (health) or not answering (feed). An app being built is
 *  listed as such and is never "down". */
export function buildSummary(o: AppsOverview, health: HealthResult[], kind: "daily" | "weekly", now = new Date()): Summary {
  const since = new Date(now.getTime() - (kind === "weekly" ? 7 : 1) * 86_400_000);
  const recent = (iso: string) => Date.parse(iso) >= since.getTime();
  const apps: SummaryApp[] = o.apps.map(r => {
    if (isBuildingResult(r)) return { name: r.name, colour: r.colour, connected: false, building: true, waiting: 0, signups: 0, billedPence: 0, paidPence: 0, down: false };
    const h = health.find(x => x.key === r.key);
    const healthDown = h ? (!h.ok || !h.data.ok || !h.data.db.ok) : false;
    const downWhy = !r.ok ? r.reason : h && !h.ok ? h.reason : h && h.ok && !h.data.db.ok ? "Database not answering" : h && h.ok && !h.data.ok ? "Says it isn't healthy" : undefined;
    return {
      name: r.name, colour: r.colour, connected: r.ok, ...(r.ok ? {} : { reason: r.reason }),
      waiting: r.ok ? r.data.inbox.length : 0,
      signups: r.ok ? r.data.inbox.filter(i => i.kind === "signup" && recent(i.createdAt)).length : 0,
      billedPence: r.ok ? r.data.money.thisMonth.billedPence : 0, paidPence: r.ok ? r.data.money.thisMonth.paidPence : 0,
      down: !r.ok || healthDown, ...(downWhy ? { downWhy } : {}),
    };
  });
  return {
    kind, since: since.toISOString(), apps,
    newSignups: o.inbox.filter(i => i.kind === "signup" && recent(i.createdAt)).map(i => ({ app: i.appName, title: i.title, ...(i.from ? { from: i.from } : {}), createdAt: i.createdAt })),
    failed: o.failedBills.filter(b => recent(b.failedAt)),
    waiting: apps.reduce((s, a) => s + a.waiting, 0),
    billedPence: apps.reduce((s, a) => s + a.billedPence, 0), paidPence: apps.reduce((s, a) => s + a.paidPence, 0),
    down: apps.filter(a => a.down).map(a => `${a.name}${a.downWhy ? ` (${a.downWhy})` : ""}`),
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const gbp = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function summarySubject(s: Summary): string {
  const bits = [s.down.length ? `${s.down.length} app${s.down.length === 1 ? "" : "s"} down` : "", s.failed.length ? `${s.failed.length} failed payment${s.failed.length === 1 ? "" : "s"}` : "", `${s.newSignups.length} new sign-up${s.newSignups.length === 1 ? "" : "s"}`, `${s.waiting} waiting`].filter(Boolean);
  return `PSG Apps ${s.kind === "weekly" ? "weekly" : "daily"} summary: ${bits.join(", ")}`;
}

/** The email itself: plain tables, everything from the apps escaped. `link` opens the Apps space. */
export function summaryHtml(s: Summary, link: string, settingsLink: string): string {
  const th = 'style="text-align:left;padding:4px 8px;font-size:12px;color:#5f626a;border-bottom:1px solid #ddd"';
  const td = 'style="padding:4px 8px;border-bottom:1px solid #eee"';
  const tdr = 'style="padding:4px 8px;border-bottom:1px solid #eee;text-align:right"';
  const h2 = (t: string) => `<h2 style="font-size:16px;margin:20px 0 6px">${esc(t)}</h2>`;
  const down = s.down.length ? `<p style="background:#fbe9e5;color:#a3361f;padding:8px 12px;font-weight:bold">Not working: ${esc(s.down.join("; "))}</p>` : `<p style="color:#2a7a4a">Every app is up.</p>`;
  const appsTable = `<table style="border-collapse:collapse;width:100%"><tr><th ${th}>App</th><th ${th}>Waiting</th><th ${th}>New sign-ups</th><th ${th}>Billed this month</th><th ${th}>Paid this month</th></tr>${s.apps.map(a => `<tr><td ${td}><span style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${/^#[0-9a-f]{6}$/i.test(a.colour) ? a.colour : "#999"};margin-right:6px"></span>${esc(a.name)}${a.building ? ` <span style="color:#5f626a">(being built)</span>` : a.connected ? "" : ` <span style="color:#a3361f">(${esc(a.reason ?? "not connected")})</span>`}</td><td ${tdr}>${a.waiting}</td><td ${tdr}>${a.signups}</td><td ${tdr}>${gbp(a.billedPence)}</td><td ${tdr}>${gbp(a.paidPence)}</td></tr>`).join("")}<tr><td ${td}><b>All apps</b></td><td ${tdr}><b>${s.waiting}</b></td><td ${tdr}><b>${s.newSignups.length}</b></td><td ${tdr}><b>${gbp(s.billedPence)}</b></td><td ${tdr}><b>${gbp(s.paidPence)}</b></td></tr></table>`;
  const signups = s.newSignups.length ? `<ul>${s.newSignups.slice(0, 30).map(x => `<li>${esc(x.app)}: ${esc(x.title)}${x.from ? ` (${esc(x.from)})` : ""}</li>`).join("")}</ul>` : "<p>None.</p>";
  const failed = s.failed.length ? `<table style="border-collapse:collapse;width:100%"><tr><th ${th}>App</th><th ${th}>Customer</th><th ${th}>Period</th><th ${th}>Amount</th></tr>${s.failed.slice(0, 30).map(b => `<tr><td ${td}>${esc(b.appName)}</td><td ${td}>${esc(b.account)}</td><td ${td}>${esc(b.period)}</td><td ${tdr}>${gbp(b.totalPence)}</td></tr>`).join("")}</table>` : "<p>None.</p>";
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1a1d21;max-width:640px">
<p style="font-size:18px;font-weight:bold;margin:0 0 4px">PSG Apps ${s.kind === "weekly" ? "this week" : "today"}</p>
<p style="color:#5f626a;margin:0 0 12px">Since ${esc(new Date(s.since).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</p>
${down}${h2("By app")}${appsTable}${h2(`New sign-ups (${s.newSignups.length})`)}${signups}${h2(`Failed payments (${s.failed.length})`)}${failed}
<p style="margin-top:20px"><a href="${esc(link)}" style="display:inline-block;background:#1a1d21;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Open PSG Apps</a></p>
<p style="color:#5f626a;font-size:12px">You get this because of your choice in PSG Apps › Summary emails. <a href="${esc(settingsLink)}">Change it</a>.</p></div>`;
}
