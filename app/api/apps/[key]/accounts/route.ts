// Apps space, New account (13 Dec 2026): create a demo, trial or standard customer account in one of PSG's apps.
// The form is checked here against the app's own options before anything is sent; who asked comes from the
// database, never the browser. Every attempt is logged (AppAccountLog). The app's answer is shown as text.
import { NextResponse } from "next/server";
import { appByKey, createAccount, getOptions, logAttempt, requireAppsCreator } from "@/lib/appsAccounts";
import { MAX_BODY_BYTES, checkCreateBody, type CreateReply } from "@/lib/appsAccountsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };
const noStore = { "cache-control": "no-store" };
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function POST(req: Request, ctx: Ctx) {
  const who = await requireAppsCreator();
  if ("error" in who) return who.error;
  const app = appByKey((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });

  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ ok: false, error: "That's too much to send" }, { status: 413 });
  let input: unknown = null;
  try { input = JSON.parse(raw); } catch { /* checked below */ }
  const o = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const attempt = { app, type: str(o.type), companyName: str(o.companyName), contactEmail: str(o.contactEmail).toLowerCase(), requestId: str(o.requestId), by: who };

  const opts = await getOptions(app);
  if (!opts.ok) {
    const reply: CreateReply = { ok: false, error: opts.reason };
    await logAttempt({ ...attempt, status: null, reply });
    return NextResponse.json(reply, { status: 502, headers: noStore });
  }
  const checked = checkCreateBody(input, opts.options);
  if (!checked.ok) {
    const reply: CreateReply = { ok: false, error: checked.error, ...(checked.field ? { field: checked.field } : {}) };
    await logAttempt({ ...attempt, status: null, reply });
    return NextResponse.json(reply, { status: 400, headers: noStore });
  }
  const { status, reply } = await createAccount(app, checked.body, who, opts.options);
  const b = checked.body;
  await logAttempt({ ...attempt, type: b.type, companyName: b.companyName, contactEmail: b.contactEmail, requestId: b.requestId, status, reply });
  const code = reply.ok ? (status === 201 ? 201 : 200) : status >= 400 && status < 500 && status !== 401 && status !== 403 ? status : 502;
  return NextResponse.json(reply, { status: code, headers: noStore });
}
