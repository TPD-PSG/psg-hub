// Creating customer accounts in PSG's apps (13 Dec 2026), server side: asks an app for its account options and
// asks it to create an account, with that app's admin token (APPS_ADMIN_TOKEN_*, never the read-only feed's).
// Says who may do it (read fresh from the database) and logs every attempt (AppAccountLog). The plain rules
// are in lib/appsAccountsCore.ts. Contract: docs/APPS_FEED.md
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canCreateAppAccounts } from "@/lib/permissions";
import { APPS, appBase, type AppDef } from "@/lib/appsFeedCore";
import {
  ACCOUNTS_PATH, OPTIONS_PATH, adminTokenEnv, parseCreateReply, parseOptions, requestedByOf,
  type AccountOptions, type ClientCreateBody, type CreateReply,
} from "@/lib/appsAccountsCore";

export const ACCOUNTS_TIMEOUT_MS = 10_000;

export const appByKey = (key: string): AppDef | null => APPS.find(a => a.key === key) ?? null;

const adminToken = (app: AppDef) => process.env[adminTokenEnv(app)]?.trim() || null;
const isTimeout = (e: unknown) => e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");

/** Server to server, with the app's admin token: no cache, never follow a redirect (the token stays put). */
export async function askAppAdmin(app: AppDef, path: string, init: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<{ status: number; json: unknown } | { noToken: true } | { timedOut: boolean }> {
  const token = adminToken(app);
  if (!token) return { noToken: true };
  try {
    const res = await fetch(appBase(app, process.env) + path, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(init.body !== undefined ? { "content-type": "application/json" } : {}) },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(ACCOUNTS_TIMEOUT_MS),
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  } catch (e) {
    return { timedOut: isTimeout(e) };
  }
}

/** The app's account options (types, plans, discount, extra fields), or why not, in plain words. */
export async function getOptions(app: AppDef): Promise<{ ok: true; options: AccountOptions } | { ok: false; reason: string }> {
  const r = await askAppAdmin(app, OPTIONS_PATH);
  if ("noToken" in r) return { ok: false, reason: `The Hub has no admin token for ${app.name} (${adminTokenEnv(app)})` };
  if ("timedOut" in r) return { ok: false, reason: r.timedOut ? `${app.name} didn't answer in time` : `Couldn't reach ${app.name}` };
  if (r.status === 401 || r.status === 403) return { ok: false, reason: `${app.name} refused the Hub's admin token (${r.status})` };
  if (r.status === 503) return { ok: false, reason: `${app.name} isn't set up for creating accounts yet` };
  if (r.status === 404) return { ok: false, reason: `${app.name} can't create accounts from the Hub yet` };
  if (r.status < 200 || r.status >= 300) return { ok: false, reason: `${app.name} returned ${r.status}` };
  const options = parseOptions(r.json, app);
  return options ? { ok: true, options } : { ok: false, reason: `${app.name} sent options the Hub couldn't read` };
}

/** Ask the app to create the account. `body` is already checked against the app's options; requestedBy is
 *  added here from the database. Returns the app's answer (cleaned) and its HTTP status (0 = no answer). */
export async function createAccount(app: AppDef, body: ClientCreateBody, by: { id: number; name: string | null; email: string | null }, options: AccountOptions): Promise<{ status: number; reply: CreateReply }> {
  const r = await askAppAdmin(app, ACCOUNTS_PATH, { method: "POST", body: { ...body, requestedBy: requestedByOf(by) } });
  if ("noToken" in r) return { status: 0, reply: { ok: false, error: `The Hub has no admin token for ${app.name}` } };
  if ("timedOut" in r) return { status: 0, reply: { ok: false, error: r.timedOut ? `${app.name} didn't answer in time. It may still have made the account: check in ${app.name}, or press Create again (the same form won't make a second one).` : `Couldn't reach ${app.name}` } };
  return { status: r.status, reply: parseCreateReply(r.json, app, r.status, options) };
}

/** Every attempt is logged, whatever happened. A failure to log never hides the app's answer. */
export async function logAttempt(e: { app: AppDef; type: string; companyName: string; contactEmail: string; requestId: string; by: { id: number; name: string | null; email: string | null }; status: number | null; reply: CreateReply }) {
  try {
    await prisma.appAccountLog.create({
      data: {
        app: e.app.key,
        type: e.type.slice(0, 20),
        companyName: e.companyName.slice(0, 200),
        contactEmail: e.contactEmail.slice(0, 254),
        ok: e.reply.ok,
        status: e.status || null,
        accountId: e.reply.ok ? e.reply.id : null,
        error: e.reply.ok ? null : e.reply.error.slice(0, 500),
        requestId: e.requestId.slice(0, 60),
        byId: e.by.id,
        byName: requestedByOf(e.by).slice(0, 250),
      },
    });
  } catch (err) {
    console.error("[apps] couldn't log a New account attempt", err);
  }
}

/** May the signed-in person create accounts in the apps? Read fresh from the database on every request. */
export async function requireAppsCreator(): Promise<{ id: number; name: string | null; email: string | null } | { error: NextResponse }> {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const id = Number(session.user.id);
  const u = Number.isInteger(id) && id > 0
    ? await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, email: true, role: true, permissions: true, deactivatedAt: true } })
    : null;
  if (!u || u.deactivatedAt || !canCreateAppAccounts(u.role, u.permissions)) {
    return { error: NextResponse.json({ error: "Creating accounts in the apps needs the tick in Admin › Users" }, { status: 403 }) };
  }
  return { id: u.id, name: u.name, email: u.email };
}
