// Apps space, New account (13 Dec 2026): that app's account options (types, plans, discount, extra fields), so
// the Hub's form fits the app. Admins and PSG staff with "Can create accounts in the apps"; checked fresh.
import { NextResponse } from "next/server";
import { appByKey, getOptions, requireAppsCreator } from "@/lib/appsAccounts";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const who = await requireAppsCreator();
  if ("error" in who) return who.error;
  const app = appByKey((await ctx.params).key);
  if (!app) return NextResponse.json({ error: "No such app" }, { status: 404 });
  const r = await getOptions(app);
  return NextResponse.json(r.ok ? { options: r.options } : { error: r.reason }, { status: r.ok ? 200 : 502, headers: { "cache-control": "no-store" } });
}
