// PSG Hub / TWS Hub apps (9 Dec 2026): email a sign-in code. Same answer whether or not the address has
// a login. Limited per address and per network.
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { allowUse } from "@/lib/rate-limit";
import { isAppName } from "@/lib/appAuthCore";
import { sendSignInCode } from "@/lib/appAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({})) as { email?: unknown; app?: unknown };
  const email = typeof b.email === "string" ? b.email.trim() : "";
  const app = isAppName(b.app) ? b.app : "psg";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return NextResponse.json({ error: "Type your email address" }, { status: 400 });
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",").pop()?.trim() || h.get("x-real-ip") || "unknown";
  if (!allowUse(`appcode:ip:${ip}`, 20, 60 * 60_000) || !allowUse(`appcode:email:${email.toLowerCase()}`, 5, 15 * 60_000)) {
    return NextResponse.json({ error: "Too many codes asked for. Try again in a few minutes." }, { status: 429 });
  }
  await sendSignInCode(email, app);
  return NextResponse.json({ ok: true, message: "If that address has a login, a code is on its way." });
}
