// Show reports filed as soon as they arrive (6 Dec 2026). Microsoft 365 tells the Hub the moment a
// new email lands in the reports mailbox's inbox (a Graph "subscription"), and the Hub runs the
// report import straight away, so the show's team hears within about a minute. The scheduled
// import (every 5 minutes in the evening, 15 in the day) carries on as the backup, and each
// scheduled run keeps the subscription alive: Microsoft ends them after a few days unless renewed.
//
// Nothing new to set up: it uses the Hub's Microsoft 365 app (AZURE_*) and CRON_SECRET, and only
// switches itself on in Railway's production environment (never on a laptop or in CI).
import { createHmac, timingSafeEqual } from "node:crypto";
import { graphAppToken, mailConfigured } from "@/lib/mail";
import { needsRenewal, watchResource, WATCH_DAYS } from "@/lib/mailWatchCore";

const MAILBOX = () => process.env.REPORTS_MAILBOX ?? "reports@production-solutions.group";
const origin = () => (process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group").replace(/\/$/, "");
export const watchUrl = () => `${origin()}/api/show-reports/mail-webhook`;

/** Only on the live Hub (Railway's production environment, which Railway names itself), where
 *  Microsoft can reach us, with the Microsoft app and cron secret set. Never on a laptop or in CI. */
export function watchable() {
  return process.env.RAILWAY_ENVIRONMENT_NAME === "production" && mailConfigured() && !!process.env.CRON_SECRET && /^https:\/\//.test(origin());
}

/** What Microsoft echoes back with each "new email" message, so we know it's really them (made from CRON_SECRET). */
export function watchSecret() {
  return createHmac("sha256", process.env.CRON_SECRET ?? "").update("reports-mail-watch").digest("hex").slice(0, 40);
}

export function isOurs(clientState: unknown) {
  if (typeof clientState !== "string" || !process.env.CRON_SECRET) return false;
  const a = Buffer.from(clientState), b = Buffer.from(watchSecret());
  return a.length === b.length && timingSafeEqual(a, b);
}

type Sub = { id: string; resource: string; notificationUrl: string; expirationDateTime: string };
let checkedAt = 0;

/** Make sure Microsoft is watching the reports inbox for us, renewing it before it runs out.
 *  Called by each scheduled import; checks Microsoft at most once an hour. Never throws. */
export async function ensureReportsWatch(): Promise<string> {
  if (!watchable()) return "off (no public address)";
  if (Date.now() - checkedAt < 60 * 60_000) return "checked recently";
  try {
    const token = await graphAppToken();
    const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const resource = watchResource(MAILBOX());
    const list = await fetch("https://graph.microsoft.com/v1.0/subscriptions", { headers: h });
    if (!list.ok) throw new Error(`listing said ${list.status}`);
    const subs = ((await list.json()) as { value?: Sub[] }).value ?? [];
    const ours = subs.find(s => s.notificationUrl === watchUrl() && s.resource.toLowerCase() === resource.toLowerCase());
    const until = new Date(Date.now() + WATCH_DAYS * 86400e3).toISOString();
    let result: string;
    if (ours && !needsRenewal(ours.expirationDateTime)) result = "on";
    else if (ours) {
      const r = await fetch(`https://graph.microsoft.com/v1.0/subscriptions/${encodeURIComponent(ours.id)}`, { method: "PATCH", headers: h, body: JSON.stringify({ expirationDateTime: until }) });
      if (!r.ok) throw new Error(`renewing said ${r.status}`);
      result = "renewed";
    } else {
      const r = await fetch("https://graph.microsoft.com/v1.0/subscriptions", {
        method: "POST", headers: h,
        body: JSON.stringify({ changeType: "created", notificationUrl: watchUrl(), resource, expirationDateTime: until, clientState: watchSecret() }),
      });
      if (!r.ok) throw new Error(`starting said ${r.status}`); // Microsoft's reply isn't logged
      result = "started";
    }
    checkedAt = Date.now();
    if (result !== "on") console.log(`[mail-watch] ${result}`);
    return result;
  } catch (e) {
    console.error("[mail-watch]", e instanceof Error ? e.message : e);
    return "failed";
  }
}

// One import at a time: a burst of emails (or one arriving mid-run) means one more run afterwards
let running = false, again = false;

/** Run the report import now, as the scheduled job would. Never throws. */
export async function importNow() {
  if (!watchable()) return; // never on a laptop: the import moves real emails
  if (running) { again = true; return; }
  running = true;
  try {
    do {
      again = false;
      // Up to 5 calls while the import says some reports were left for the next batch (as the cron does)
      for (let run = 1; run <= 5; run++) {
        const r = await fetch(`${origin()}/api/show-reports/ingest`, { method: "POST", headers: { "x-cron-secret": process.env.CRON_SECRET ?? "", "Content-Type": "application/json" } });
        const body = await r.json().catch(() => null) as { deferred?: number } | null;
        if (!r.ok) { console.error(`[mail-watch] import said ${r.status}`); break; }
        if (!body?.deferred) break;
      }
    } while (again);
  } catch (e) {
    console.error("[mail-watch] import", e instanceof Error ? e.message : e);
  } finally {
    running = false;
  }
}
