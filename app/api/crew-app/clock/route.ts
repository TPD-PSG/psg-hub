// Crew app (stage 5a, 7 Dec 2026): clock in or out. POST {pickId, action: "in" | "out", lat, lng,
// accuracy} with where the phone says they are, or {noLocation: true} if they refused or it failed
// (they still clock in, flagged for the PM). Crew logins only, on their own places.
// Stage 5c: clocking in with a briefing to sign needs signOff {agree: true, name}; without it the
// answer is 400 with the briefing to show.
// Phone apps (9 Dec 2026): pressedAt (ISO) is when they pressed it on a phone with no signal; it's
// used for the times (up to 12 hours back) and the PM sees it was sent later.
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { clock } from "@/lib/crewClock";
import { readPressedAt, readWhere } from "@/lib/crewClockCore";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  const pickId = Number(b?.pickId), action = b?.action;
  if (!b || !Number.isInteger(pickId) || (action !== "in" && action !== "out")) return NextResponse.json({ error: "Clock in or out of a shift" }, { status: 400 });
  const now = new Date(), pressed = readPressedAt(b.pressedAt, now);
  if ("error" in pressed) return NextResponse.json({ error: pressed.error }, { status: 400 });
  const r = await clock(u.crew.id, pickId, action, readWhere(b), pressed.at, b.signOff, pressed.sentLater ? now : null);
  if ("error" in r) return NextResponse.json({ error: r.error, ...("briefing" in r ? { briefing: r.briefing } : {}) }, { status: r.status });
  return NextResponse.json(r);
}
