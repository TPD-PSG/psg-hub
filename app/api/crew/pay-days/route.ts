// Crew pay days (replacing TeamTrack, stage 0, 7 Dec 2026): the next pay days with the shifts each one takes,
// and the rules. Anyone with Crew or Productions can look; only admins change the rules.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { nextPayDays, PAY_DAY_YEARS, readPayRules } from "@/lib/crewCore";
import { payRules, savePayRules } from "@/lib/crewPay";
import { londonToday } from "@/lib/today";

const today = () => londonToday();

async function view() {
  const rules = await payRules();
  return { rules, upcoming: nextPayDays(today(), 4, rules), lastYear: PAY_DAY_YEARS[PAY_DAY_YEARS.length - 1] };
}

export async function GET() {
  const u = (await auth())?.user as { role?: string } | undefined;
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ ...(await view()), canEdit: u.role === "admin" });
}

export async function PUT(req: Request) {
  const u = (await auth())?.user as { role?: string } | undefined;
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (u.role !== "admin") return NextResponse.json({ error: "Only admins can change the pay-day rules" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const day = Number(b.cutoffDay);
  if (!Number.isInteger(day) || day < 0 || day > 6) return NextResponse.json({ error: "Pick the day shifts stop at" }, { status: 400 });
  if (b.bankHoliday !== "before" && b.bankHoliday !== "after") return NextResponse.json({ error: "Pick the working day before or after" }, { status: 400 });
  await savePayRules(readPayRules(b));
  return NextResponse.json({ ...(await view()), canEdit: true });
}
