// PSG Hub / TWS Hub apps (9 Dec 2026): check the emailed code and sign this phone in. The token is
// shown once; the phone keeps it in its secure store.
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { allowUse } from "@/lib/rate-limit";
import { isAppName } from "@/lib/appAuthCore";
import { verifySignInCode, appMe } from "@/lib/appAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({})) as { email?: unknown; code?: unknown; app?: unknown; deviceName?: unknown; platform?: unknown; appCode?: unknown };
  const email = typeof b.email === "string" ? b.email.trim() : "";
  const code = typeof b.code === "string" ? b.code.replace(/\s/g, "") : "";
  if (!email || !/^\d{6}$/.test(code)) return NextResponse.json({ error: "Type the 6-figure code from the email" }, { status: 400 });
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",").pop()?.trim() || h.get("x-real-ip") || "unknown";
  if (!allowUse(`appverify:ip:${ip}`, 30, 15 * 60_000)) return NextResponse.json({ error: "Too many tries. Wait a few minutes." }, { status: 429 });
  const app = isAppName(b.app) ? b.app : "psg";
  const r = await verifySignInCode(email, code, { app, name: typeof b.deviceName === "string" ? b.deviceName : null, platform: typeof b.platform === "string" ? b.platform : null }, typeof b.appCode === "string" ? b.appCode : null);
  // twoStep: the app asks for the authenticator code (13 Dec 2026)
  if (!r.ok) return NextResponse.json({ error: r.error, ...(r.twoStep ? { twoStep: true } : {}) }, { status: r.status });
  return NextResponse.json({ token: r.token, me: await appMe(r.userId, app) });
}
