// Apps space, wave 2 (13 Dec 2026): "Sign in to help". Asks the app for a one-time, 5-minute sign-in link to a
// customer's account; the app only gives one while the customer has switched on "Let PSG support sign in".
// "Can sign in to customer accounts", checked fresh; a reason is required. Logged (AppActionLog) every time.
// The link is used only if it's https:// on that app's own site.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { appByKey } from "@/lib/appsAccounts";
import { accountDetail, logAction, supportSession } from "@/lib/appsActions";
import { MAX_BODY_BYTES } from "@/lib/appsAccountsCore";
import { checkSupportBody, isTargetId } from "@/lib/appsActionsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };
const noStore = { "cache-control": "no-store" };

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireApps("signin");
  if ("error" in who) return who.error;
  const app = appByKey((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ ok: false, error: "That's too much to send" }, { status: 413 });
  let input: unknown = null;
  try { input = JSON.parse(raw); } catch { /* checked below */ }
  const o = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const id = typeof o.accountId === "string" ? o.accountId.trim() : "";
  const target = id.startsWith("account-") ? id : `account-${id}`;
  if (!id || !isTargetId(target)) return NextResponse.json({ ok: false, error: "Which account?" }, { status: 400 });
  const base = { app, action: "support-session", target, requestId: typeof o.requestId === "string" ? o.requestId : "", by: who };
  const checked = checkSupportBody(input);
  if (!checked.ok) {
    await logAction({ ...base, status: null, ok: false, error: checked.error });
    return NextResponse.json({ ok: false, error: checked.error, ...(checked.field ? { field: checked.field } : {}) }, { status: 400, headers: noStore });
  }
  // The customer must allow it now (the app checks too)
  const acc = await accountDetail(app, target);
  if (!acc.ok || !acc.account.supportAccess.allowed) {
    const error = acc.ok ? "The customer hasn't switched on PSG support sign-in" : acc.reason;
    await logAction({ ...base, text: checked.reason, status: null, ok: false, error });
    return NextResponse.json({ ok: false, error }, { status: acc.ok ? 409 : 502, headers: noStore });
  }
  const { status, reply } = await supportSession(app, target, checked.reason, checked.requestId, who);
  await logAction({ ...base, text: checked.reason, requestId: checked.requestId, status, ok: reply.ok, ...(reply.ok ? { message: `Sign-in link made, valid until ${reply.expiresAt || "soon"}` } : { error: reply.error }) });
  return NextResponse.json(reply, { status: reply.ok ? 200 : 502, headers: noStore });
}
