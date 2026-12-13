// Apps space, wave 2 (13 Dec 2026): one customer account in an app: contacts, bills, open items, the actions that
// can be done now and whether the customer allows PSG support to sign in. Anyone who can see Apps (checked fresh);
// the actions show only for "Can act in the apps", the sign-in only for "Can sign in to customer accounts".
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { appByKey } from "@/lib/appsAccounts";
import { accountDetail } from "@/lib/appsActions";
import { isTargetId } from "@/lib/appsActionsCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string; id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const { key, id } = await ctx.params;
  const app = appByKey(key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const target = id.startsWith("account-") ? id : `account-${id}`;
  if (!isTargetId(target)) return NextResponse.json({ error: "No such account" }, { status: 404 });
  const r = await accountDetail(app, target);
  if (!r.ok) return NextResponse.json({ error: r.reason }, { status: 502, headers: { "cache-control": "no-store" } });
  return NextResponse.json({ account: { ...r.account, actions: who.canManage ? r.account.actions : [] }, canManage: who.canManage, canSignIn: who.canSignIn }, { headers: { "cache-control": "no-store" } });
}
