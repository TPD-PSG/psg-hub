// Replacing TeamTrack, TWS stage part b (7 Dec 2026): the standard workshop day (08:00–16:30 with a
// 30-minute lunch unless changed) and where the workshop is. Everyone in the space sees it; workshop
// managers and admins change it.
import { NextResponse } from "next/server";
import { staffInSpace } from "@/lib/spaceAccess";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { cleanWorkshopDay, workshopHours } from "@/lib/workshopDayCore";
import { saveWorkshopDay, workshopDay } from "@/lib/workshopCrew";

export const dynamic = "force-dynamic";

async function open(slug: string) {
  const s = await staffInSpace(slug);
  if ("error" in s) return s;
  if (s.space.kind === "rentals") return { error: NextResponse.json({ error: "This is for workshop spaces" }, { status: 404 }) };
  return s;
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await open((await params).slug);
  if ("error" in s) return s.error;
  const day = await workshopDay(s.space.id);
  return NextResponse.json({ day, hours: workshopHours(day), canEdit: await isWorkshopManager(s.user.userId, s.user.role, s.space.id) });
}

export async function PUT(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await open((await params).slug);
  if ("error" in s) return s.error;
  if (!(await isWorkshopManager(s.user.userId, s.user.role, s.space.id))) return NextResponse.json({ error: "Only workshop managers can change the workshop day" }, { status: 403 });
  const c = cleanWorkshopDay(await req.json().catch(() => ({})));
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
  await saveWorkshopDay(s.space.id, c.data);
  return NextResponse.json({ day: c.data, hours: workshopHours(c.data), canEdit: true });
}
