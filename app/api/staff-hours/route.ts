// Replacing TeamTrack, stage 1d: working hours against the 48-hour weekly average. Admins see every PSG
// staff login; anyone else on the staff sees only their own.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { workingHours } from "@/lib/workingTime";
import { WTD_WEEKLY, WTD_WEEKS } from "@/lib/workingTimeCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string };
  if (u.role !== "admin" && u.role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const admin = u.role === "admin";
  return NextResponse.json({ people: await workingHours(admin ? null : [Number(u.id)]), admin, limit: WTD_WEEKLY, weeks: WTD_WEEKS });
}
