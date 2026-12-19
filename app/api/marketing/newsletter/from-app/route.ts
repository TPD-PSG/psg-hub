// PSG mailing list stage 2 (19 Dec 2026): the apps send people in (public route; each app proves who it is with
// its own secret, MAILING_LIST_TOKEN_<APP>, sent as "Authorization: Bearer …"). POST JSON
// { app: "stage-door", contacts: [{ email, name?, organisation?, source, optOut? }] } (or one contact's fields at
// the top level), at most 200 a call. Each answer says what happened to that address. Contract: docs/MAILING_LIST_FEED.md
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { addFromApp } from "@/lib/marketingEmail";
import { appContactInput, appTokenEnv, type AppContactResult } from "@/lib/marketingEmailCore";

export const dynamic = "force-dynamic";
const MAX = 200;

const same = (a: string, b: string) => {
  const x = crypto.createHash("sha256").update(a).digest(), y = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(x, y);
};

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send JSON" }, { status: 400 });
  const appKey = typeof body.app === "string" ? body.app.trim().toLowerCase() : "";
  const expected = appKey ? process.env[appTokenEnv(appKey)]?.trim() : undefined;
  const sent = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  // The same answer for an unknown app, an app with no secret set and a wrong secret
  if (!expected || expected.length < 32 || !sent || !same(sent, expected)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const brand = await prisma.marketingBrand.findFirst({ where: { appKey, isApp: true, active: true }, select: { id: true, name: true } });
  if (!brand) return NextResponse.json({ error: `No active app brand has the key ${appKey}: tick it as an app on Marketing › Brands` }, { status: 404 });

  const list = Array.isArray(body.contacts) ? body.contacts : [body];
  if (!list.length) return NextResponse.json({ error: "No contacts" }, { status: 400 });
  if (list.length > MAX) return NextResponse.json({ error: `At most ${MAX} contacts a call` }, { status: 413 });

  const results: { email: string | null; result: AppContactResult; error?: string }[] = [];
  for (const raw of list) {
    const c = appContactInput(raw);
    if ("error" in c) { results.push({ email: null, result: "invalid", error: c.error }); continue; }
    try { results.push({ email: c.email, result: await addFromApp(brand, c) }); }
    catch (e) { console.error("[mailing list from app]", appKey, e instanceof Error ? e.message : e); results.push({ email: c.email, result: "invalid", error: "Couldn't save it" }); }
  }
  const counts = results.reduce<Record<string, number>>((m, r) => ({ ...m, [r.result]: (m[r.result] ?? 0) + 1 }), {});
  return NextResponse.json({ ok: true, app: appKey, counts, results });
}
