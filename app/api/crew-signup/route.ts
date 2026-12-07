// Replacing TeamTrack, stage 1c (7 Dec 2026): the public "join our crew" form posts here. No login.
// Bots are turned away like the website forms (hidden "website" field, 2-second minimum); each address
// may send 3 an hour. The same answer is given whether or not the email is already known.
import { NextRequest, NextResponse } from "next/server";
import { looksLikeBot } from "@/lib/marketingLeadCore";
import { readSignup, SIGNUPS_PER_HOUR } from "@/lib/crewSignupCore";
import { submitSignup } from "@/lib/crewSignup";

export const dynamic = "force-dynamic";
const sent = new Map<string, number[]>();
const DONE = { ok: true, message: "Nearly there: check your email and tap the link to confirm it's you." };

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Fill in the form first" }, { status: 400 });
  if (looksLikeBot(b)) return NextResponse.json(DONE, { status: 201 });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (sent.get(ip) ?? []).filter(t => now - t < 3600e3);
  if (recent.length >= SIGNUPS_PER_HOUR) return NextResponse.json({ error: "Thanks, we've had a few from you already. Try again in an hour." }, { status: 429 });
  const r = readSignup(b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  sent.set(ip, [...recent, now]);
  await submitSignup(r.signup, ip === "unknown" ? null : ip);
  return NextResponse.json(DONE, { status: 201 });
}
