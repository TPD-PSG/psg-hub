// Replacing TeamTrack, stage 1c (7 Dec 2026): the public "join our crew" form posts here. No login.
// Bots are turned away like the website forms (hidden "website" field, 2-second minimum); each address
// may send 3 an hour. The same answer is given whether or not the email is already known.
import { NextRequest, NextResponse } from "next/server";
import { looksLikeBot } from "@/lib/marketingLeadCore";
import { readSignup, SIGNUPS_PER_HOUR } from "@/lib/crewSignupCore";
import { submitSignup } from "@/lib/crewSignup";
import { cleanGrades } from "@/lib/skillsCore";
import { activeSkillIds, skillList } from "@/lib/skills";
import { currentPolicy } from "@/lib/hsPolicy";

export const dynamic = "force-dynamic";
const sent = new Map<string, number[]>();
const DONE = { ok: true, message: "Nearly there: check your email and tap the link to confirm it's you." };

/** The skill list, so people can grade themselves (names only; 7 Dec 2026). */
export async function GET() {
  return NextResponse.json({ groups: (await skillList()).map(g => ({ name: g.name, skills: g.skills.map(k => ({ id: k.id, name: k.name })) })).filter(g => g.skills.length) });
}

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
  const grades = cleanGrades(b.grades, await activeSkillIds());
  if ("error" in grades) return NextResponse.json({ error: grades.error }, { status: 400 });
  // The H&S policy in force (group H&S stage 2): they must say they've read it
  const policy = await currentPolicy();
  if (policy && (b.hsPolicy !== true || b.hsPolicyToken !== policy.publicToken)) return NextResponse.json({ error: "Tick to say you've read our Health and Safety Policy" }, { status: 400 });
  sent.set(ip, [...recent, now]);
  await submitSignup(r.signup, ip === "unknown" ? null : ip, grades, policy?.id ?? null);
  return NextResponse.json(DONE, { status: 201 });
}
