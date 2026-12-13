// The Apps space (13 Dec 2026), server side: asks each PSG app for its overview (all four at once, 6 seconds
// each), keeps each answer for 60 seconds so the apps aren't asked on every page load, and says who may look.
// Server only (it reads the APPS_FEED_TOKEN_* secrets). The plain rules are in lib/appsFeedCore.ts; nothing
// here knows about the page, so Finance can call appsOverview() later. Contract: docs/APPS_FEED.md
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canCreateAppAccounts, canSeeApps } from "@/lib/permissions";
import { APPS, combine, failReason, feedUrl, parseOverview, type AppDef, type AppResult, type AppsOverview } from "@/lib/appsFeedCore";

export const FEED_TIMEOUT_MS = 6000;
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; result: AppResult }>();

async function askApp(app: AppDef): Promise<AppResult> {
  const head = { key: app.key, name: app.name, colour: app.colour, fetchedAt: new Date().toISOString() };
  const token = process.env[`APPS_FEED_TOKEN_${app.env}`]?.trim();
  if (!token) return { ...head, ok: false, reason: failReason({ noToken: true }) };
  try {
    const res = await fetch(feedUrl(app, process.env), {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      cache: "no-store",
      redirect: "error", // never carry the token somewhere else
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });
    if (!res.ok) return { ...head, ok: false, reason: failReason({ status: res.status }) };
    const data = parseOverview(await res.json().catch(() => null), app);
    return data ? { ...head, ok: true, data } : { ...head, ok: false, reason: failReason({ badReply: true }) };
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { ...head, ok: false, reason: failReason({ timedOut }) };
  }
}

/** One app's result, from the last minute's copy unless `fresh` (the Refresh button). */
export async function appResult(app: AppDef, fresh = false): Promise<AppResult> {
  const hit = cache.get(app.key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.result;
  const result = await askApp(app);
  cache.set(app.key, { at: Date.now(), result });
  return result;
}

/** Every app at once: the cards, the combined inbox and the totals. One app failing never stops the rest. */
export async function appsOverview({ fresh = false }: { fresh?: boolean } = {}): Promise<AppsOverview> {
  return combine(await Promise.all(APPS.map(a => appResult(a, fresh))));
}

/** May the signed-in person see the Apps space? Role and permissions are read fresh from the database
 *  (not the up-to-5-minutes-old session), so untick it in Admin → Users and it's gone at once. */
export async function appsViewer(): Promise<{ userId: number; canCreate: boolean } | null> {
  const id = Number((await auth())?.user?.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const u = await prisma.user.findUnique({ where: { id }, select: { role: true, permissions: true, deactivatedAt: true } });
  return u && !u.deactivatedAt && canSeeApps(u.role, u.permissions) ? { userId: id, canCreate: canCreateAppAccounts(u.role, u.permissions) } : null;
}

/** For the Apps API routes: the viewer, or the answer to send back. */
export async function requireAppsViewer(): Promise<{ userId: number; canCreate: boolean } | { error: NextResponse }> {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const v = await appsViewer();
  return v ?? { error: NextResponse.json({ error: "You need the Apps section for this" }, { status: 403 }) };
}
