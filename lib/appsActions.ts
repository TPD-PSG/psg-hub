// Acting in PSG's apps (13 Dec 2026, wave 2), server side: an inbox item's detail, doing an action, customer
// look-up across every live app, an account's detail, and a support sign-in link. Every call uses that app's admin
// token (APPS_ADMIN_TOKEN_*), no cache, no redirects, 10 seconds. Every action is logged (AppActionLog), whatever
// happened. The plain rules are in lib/appsActionsCore.ts. Contract: docs/APPS_FEED.md
import { prisma } from "@/lib/prisma";
import { LIVE_APPS, type AppDef } from "@/lib/appsFeedCore";
import { askAppAdmin } from "@/lib/appsAccounts";
import { adminTokenEnv, requestedByOf } from "@/lib/appsAccountsCore";
import {
  ACCOUNT_PATH, ACTIONS_PATH, ITEM_PATH, LOOKUP_PATH, SUPPORT_SESSION_PATH, accountIdOf,
  parseAccountDetail, parseActionReply, parseItemDetail, parseLookup, parseSupportReply,
  type AccountDetail, type ActionReply, type AppLookup, type ClientActionBody, type ItemDetail, type SupportSessionOk, type ActionErr,
} from "@/lib/appsActionsCore";

type By = { id: number; name: string | null; email: string | null };

/** Why a read didn't work, in plain words. */
function readFail(app: AppDef, r: Awaited<ReturnType<typeof askAppAdmin>>, what: string): string | null {
  if ("noToken" in r) return `The Hub has no admin token for ${app.name} (${adminTokenEnv(app)})`;
  if ("timedOut" in r) return r.timedOut ? `${app.name} didn't answer in time` : `Couldn't reach ${app.name}`;
  if (r.status === 401 || r.status === 403) return `${app.name} refused the Hub's admin token (${r.status})`;
  if (r.status === 404) return `${app.name} couldn't find that ${what} (or can't show it to the Hub yet)`;
  if (r.status === 503) return `${app.name} isn't set up for this yet`;
  if (r.status < 200 || r.status >= 300) return `${app.name} returned ${r.status}`;
  return null;
}

export async function itemDetail(app: AppDef, id: string): Promise<{ ok: true; item: ItemDetail } | { ok: false; reason: string }> {
  const r = await askAppAdmin(app, ITEM_PATH(id));
  const why = readFail(app, r, "item");
  if (why || !("status" in r)) return { ok: false, reason: why ?? "No answer" };
  const item = parseItemDetail(r.json, app);
  return item ? { ok: true, item } : { ok: false, reason: `${app.name} sent an item the Hub couldn't read` };
}

export async function accountDetail(app: AppDef, target: string): Promise<{ ok: true; account: AccountDetail } | { ok: false; reason: string }> {
  const r = await askAppAdmin(app, ACCOUNT_PATH(accountIdOf(target)));
  const why = readFail(app, r, "account");
  if (why || !("status" in r)) return { ok: false, reason: why ?? "No answer" };
  const account = parseAccountDetail(r.json, app);
  return account ? { ok: true, account } : { ok: false, reason: `${app.name} sent an account the Hub couldn't read` };
}

/** Search every live app at once (not one being built); one app failing never stops the rest. */
export async function lookupAll(q: string): Promise<AppLookup[]> {
  return Promise.all(LIVE_APPS.map(async app => {
    const head = { key: app.key, name: app.name, colour: app.colour };
    const r = await askAppAdmin(app, LOOKUP_PATH(q));
    const why = readFail(app, r, "search");
    if (why || !("status" in r)) return { ...head, ok: false as const, reason: why ?? "No answer" };
    return { ...head, ok: true as const, hits: parseLookup(r.json, app) };
  }));
}

/** Do an action the app offered (already checked); requestedBy from the database. */
export async function doAction(app: AppDef, body: ClientActionBody, by: By, fields: string[]): Promise<{ status: number; reply: ActionReply }> {
  const r = await askAppAdmin(app, ACTIONS_PATH, { method: "POST", body: { ...body, requestedBy: requestedByOf(by) } });
  if ("noToken" in r) return { status: 0, reply: { ok: false, error: `The Hub has no admin token for ${app.name}` } };
  if ("timedOut" in r) return { status: 0, reply: { ok: false, error: r.timedOut ? `${app.name} didn't answer in time. It may still have done it: check in ${app.name}, or press the button again (the same request won't be done twice).` : `Couldn't reach ${app.name}` } };
  return { status: r.status, reply: parseActionReply(r.json, app, r.status, fields) };
}

export async function supportSession(app: AppDef, accountTarget: string, reason: string, requestId: string, by: By): Promise<{ status: number; reply: SupportSessionOk | ActionErr }> {
  const r = await askAppAdmin(app, SUPPORT_SESSION_PATH, { method: "POST", body: { accountId: accountIdOf(accountTarget), reason, requestId, requestedBy: requestedByOf(by) } });
  if ("noToken" in r) return { status: 0, reply: { ok: false, error: `The Hub has no admin token for ${app.name}` } };
  if ("timedOut" in r) return { status: 0, reply: { ok: false, error: r.timedOut ? `${app.name} didn't answer in time` : `Couldn't reach ${app.name}` } };
  return { status: r.status, reply: parseSupportReply(r.json, app, r.status) };
}

/** Every action is logged, whatever happened. A failure to log never hides the app's answer. */
export async function logAction(e: { app: AppDef; action: string; target: string; text?: string; values?: Record<string, string>; requestId: string; by: By; status: number | null; ok: boolean; message?: string; error?: string }) {
  try {
    await prisma.appActionLog.create({
      data: {
        app: e.app.key, action: e.action.slice(0, 60) || "(none)", target: e.target.slice(0, 100) || "(none)",
        text: e.text ? e.text.slice(0, 4000) : null, values: e.values && Object.keys(e.values).length ? JSON.stringify(e.values).slice(0, 2000) : null,
        ok: e.ok, status: e.status || null, message: e.message?.slice(0, 500) ?? null, error: e.error?.slice(0, 500) ?? null,
        requestId: e.requestId.slice(0, 60), byId: e.by.id, byName: requestedByOf(e.by).slice(0, 250),
      },
    });
  } catch (err) {
    console.error("[apps] couldn't log an action", err);
  }
}
