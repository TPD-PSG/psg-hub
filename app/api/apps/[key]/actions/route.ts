// Apps space, wave 2 (13 Dec 2026): do something in an app — reply to support, resolve, approve or decline, or an
// account action (extend a trial, suspend, change plan, resend the invite). "Can act in the apps", checked fresh.
// The action is checked here against what the app says can be done to that item or account right now, before
// anything is sent; who asked comes from the database. Every attempt is logged (AppActionLog).
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { appByKey } from "@/lib/appsAccounts";
import { accountDetail, doAction, itemDetail, logAction } from "@/lib/appsActions";
import { MAX_BODY_BYTES } from "@/lib/appsAccountsCore";
import { checkActionBody, isTargetId } from "@/lib/appsActionsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };
const noStore = { "cache-control": "no-store" };
const str = (v: unknown, n = 100) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("manage");
  if ("error" in who) return who.error;
  const app = appByKey((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ ok: false, error: "That's too much to send" }, { status: 413 });
  let input: unknown = null;
  try { input = JSON.parse(raw); } catch { /* checked below */ }
  const o = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const target = str(o.target);
  if (!isTargetId(target)) return NextResponse.json({ ok: false, error: "Nothing to act on" }, { status: 400 });
  const base = { app, action: str(o.action, 60), target, text: str(o.text, 4000) || undefined, requestId: str(o.requestId, 60), by: who };

  // What can be done to it now, from the app itself
  const offered = target.startsWith("account-") ? await accountDetail(app, target).then(r => (r.ok ? { ok: true as const, actions: r.account.actions } : r)) : await itemDetail(app, target).then(r => (r.ok ? { ok: true as const, actions: r.item.actions } : r));
  if (!offered.ok) {
    await logAction({ ...base, status: null, ok: false, error: offered.reason });
    return NextResponse.json({ ok: false, error: offered.reason }, { status: 502, headers: noStore });
  }
  const checked = checkActionBody(input, offered.actions, target);
  if (!checked.ok) {
    await logAction({ ...base, status: null, ok: false, error: checked.error });
    return NextResponse.json({ ok: false, error: checked.error, ...(checked.field ? { field: checked.field } : {}) }, { status: 400, headers: noStore });
  }
  const { status, reply } = await doAction(app, checked.body, who, (checked.def.fields ?? []).map(f => f.key));
  await logAction({ ...base, action: checked.body.action, text: checked.body.text, values: checked.body.values, requestId: checked.body.requestId, status, ok: reply.ok, ...(reply.ok ? { message: reply.message } : { error: reply.error }) });
  const code = reply.ok ? 200 : status >= 400 && status < 500 && status !== 401 && status !== 403 ? status : 502;
  return NextResponse.json(reply, { status: code, headers: noStore });
}
