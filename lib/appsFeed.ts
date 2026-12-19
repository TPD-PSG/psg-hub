// The Apps space (13 Dec 2026), server side: asks each PSG app for its overview (all four at once, 6 seconds
// each; never an app still being built), keeps each answer for 60 seconds so the apps aren't asked on every page load, and says who may look.
// Server only (it reads the APPS_FEED_TOKEN_* secrets). The plain rules are in lib/appsFeedCore.ts; nothing
// here knows about the page, so Finance can call appsOverview() later. Contract: docs/APPS_FEED.md
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canManageApps, canSeeApps, canSupportSignIn } from "@/lib/permissions";
import { APPS, FEED_PATH, HEALTH_PATH, buildingHealth, buildingResult, combine, failReason, feedPlan, parseHealth, parseOverview, type AppDef, type AppResult, type AppsOverview, type HealthResult } from "@/lib/appsFeedCore";

export const FEED_TIMEOUT_MS = 6000;
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; result: AppResult }>();

async function askApp(app: AppDef): Promise<AppResult> {
  const plan = feedPlan(app, process.env, app.feedPath ?? FEED_PATH);
  if ("building" in plan) return buildingResult(app); // no feed yet: never asked
  const head = { key: app.key, name: app.name, colour: app.colour, fetchedAt: new Date().toISOString() };
  if ("noToken" in plan) return { ...head, ok: false, reason: failReason({ noToken: true }) };
  try {
    const res = await fetch(plan.url, {
      headers: { authorization: `Bearer ${plan.token}`, accept: "application/json" },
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

/** The signed-in person, if they may see the Apps section, with what else they may do. Role and permissions are
 *  read fresh from the database (not the up-to-5-minutes-old session), so untick it in Admin → Users and it's
 *  gone at once. */
export async function appsUser(): Promise<AppsUser | null> {
  const id = Number((await auth())?.user?.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const u = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, email: true, role: true, permissions: true, deactivatedAt: true } });
  if (!u || u.deactivatedAt || !canSeeApps(u.role, u.permissions)) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role, canManage: canManageApps(u.role, u.permissions), canSignIn: canSupportSignIn(u.role, u.permissions) };
}
export type AppsUser = { id: number; name: string; email: string; role: string; canManage: boolean; canSignIn: boolean };

/** May the signed-in person see the Apps space? (and may they act in the apps) */
export async function appsViewer(): Promise<{ userId: number; canManage: boolean; canSignIn: boolean } | null> {
  const u = await appsUser();
  return u ? { userId: u.id, canManage: u.canManage, canSignIn: u.canSignIn } : null;
}

/** For the Apps API routes: the person, or the answer to send back. `need`: "view" (the Apps tick), "manage"
 *  (Can act in the apps) or "signin" (Can sign in to customer accounts). Checked fresh on every request. */
export async function requireApps(need: "view" | "manage" | "signin" = "view"): Promise<AppsUser | { error: NextResponse }> {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const u = await appsUser();
  if (!u) return { error: NextResponse.json({ error: "You need the Apps section for this" }, { status: 403 }) };
  if (need === "manage" && !u.canManage) return { error: NextResponse.json({ error: "Acting in the apps needs the tick in Admin › Users (Can act in the apps)" }, { status: 403 }) };
  if (need === "signin" && !u.canSignIn) return { error: NextResponse.json({ error: "Signing in to customer accounts needs the tick in Admin › Users" }, { status: 403 }) };
  return u;
}

/** Kept for the overview route. */
export async function requireAppsViewer(): Promise<{ userId: number } | { error: NextResponse }> {
  const u = await requireApps("view");
  return "error" in u ? u : { userId: u.id };
}

// ── Health (wave 2): GET health with the read-only feed token, kept 60 seconds ─────────────────────────────
const healthCache = new Map<string, { at: number; result: HealthResult }>();

async function askHealth(app: AppDef): Promise<HealthResult> {
  const plan = feedPlan(app, process.env, HEALTH_PATH);
  if ("building" in plan) return buildingHealth(app); // no feed yet: never asked
  const head = { key: app.key, name: app.name, colour: app.colour, checkedAt: new Date().toISOString() };
  if ("noToken" in plan) return { ...head, ok: false, reason: failReason({ noToken: true }) };
  try {
    const res = await fetch(plan.url, {
      headers: { authorization: `Bearer ${plan.token}`, accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });
    // A 503 with a health body is still an answer: the app is up but says it isn't healthy
    const data = parseHealth(await res.json().catch(() => null), app);
    if (data) return { ...head, ok: true, data };
    return { ...head, ok: false, reason: res.ok ? failReason({ badReply: true }) : failReason({ status: res.status }) };
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { ...head, ok: false, reason: failReason({ timedOut }) };
  }
}

/** Every app's health at once, from the last minute's copy unless `fresh`. */
export async function appsHealth({ fresh = false }: { fresh?: boolean } = {}): Promise<HealthResult[]> {
  return Promise.all(APPS.map(async app => {
    const hit = healthCache.get(app.key);
    if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.result;
    const result = await askHealth(app);
    healthCache.set(app.key, { at: Date.now(), result });
    return result;
  }));
}
