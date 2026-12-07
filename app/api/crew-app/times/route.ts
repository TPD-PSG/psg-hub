// Crew app (stage 4b part 1, 7 Dec 2026): check your times. GET the days they've worked (to check, and
// sent); POST {pickId, date, ok: true} for "Times are right", or {pickId, date, call, end, splitCall,
// splitEnd, note} to query them (the PM is told).
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { checkTimes, myTimes } from "@/lib/crewTimes";
import { readWorked } from "@/lib/crewTimesCore";
import { isoDay } from "@/lib/crewCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json(await myTimes(u.crew.id));
}

export async function POST(req: Request) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  const pickId = Number(b?.pickId), date = isoDay(b?.date);
  if (!b || !Number.isInteger(pickId) || !date) return NextResponse.json({ error: "Pick the day" }, { status: 400 });
  let answer: Parameters<typeof checkTimes>[3];
  if (b.ok === true) answer = { ok: true };
  else {
    const w = readWorked(b);
    if ("error" in w) return NextResponse.json({ error: w.error }, { status: 400 });
    const note = typeof b.note === "string" ? b.note.trim().slice(0, 300) : "";
    if (!note) return NextResponse.json({ error: "Say what was different, so the PM knows" }, { status: 400 });
    answer = { worked: w.data, note };
  }
  const r = await checkTimes(u.crew.id, pickId, date, answer);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(await myTimes(u.crew.id));
}
