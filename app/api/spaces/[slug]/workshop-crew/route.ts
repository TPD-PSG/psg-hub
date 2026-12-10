// Replacing TeamTrack, TWS stage part b (7 Dec 2026): who's in the workshop, week by week. PSG staff
// who can open the workshop space; freelancers work from My work. PSG work shows only as "Busy (PSG)".
import { NextResponse } from "next/server";
import { staffInSpace } from "@/lib/spaceAccess";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { workshopCrewGrid, workshopDay } from "@/lib/workshopCrew";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInSpace((await params).slug);
  if ("error" in s) return s.error;
  if (s.space.kind === "rentals") return NextResponse.json({ error: "This is for workshop spaces" }, { status: 404 });
  const u = new URL(req.url);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(u.searchParams.get("from") ?? "") ? u.searchParams.get("from")! : londonToday();
  const weeks = Math.min(26, Math.max(1, Number(u.searchParams.get("weeks")) || 8));
  const [grid, day, manager] = await Promise.all([workshopCrewGrid(s.space.id, from, weeks), workshopDay(s.space.id), isWorkshopManager(s.user.userId, s.user.role, s.space.id)]);
  return NextResponse.json({ space: s.space, day, canEditDay: manager, ...grid });
}
