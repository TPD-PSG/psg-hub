// The resource planner (resource planning, Dec 2026), PSG staff only: every staff member, and every
// freelancer in the crew directory booked in the weeks shown, with what they're down for each day.
// GET ?from=YYYY-MM-DD (any day; the planner starts on its Monday) &weeks=1..12 (default 4).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/quoteData";
import { companyLimit } from "@/lib/companyScope";
import { planDays } from "@/lib/planner";
import { STAFF_WHERE } from "@/lib/leaveServer";
import { crewItems, staffItems } from "@/lib/plannerServer";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await requireStaff();
  if ("error" in s) return s.error;
  const q = new URL(req.url).searchParams;
  const raw = q.get("from") ?? "";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(raw) && !isNaN(Date.parse(raw)) ? raw : new Date().toISOString().slice(0, 10);
  const weeks = Math.min(12, Math.max(1, Number(q.get("weeks")) || 4));
  const days = planDays(from, weeks);
  const first = days[0], last = days[days.length - 1];
  const limit = s.role === "admin" ? null : await companyLimit(s.userId);

  const [people, staff, crew] = await Promise.all([
    prisma.user.findMany({ where: STAFF_WHERE, select: { id: true, name: true, color: true, homeEntity: { select: { id: true, name: true, shortName: true } } }, orderBy: { name: "asc" } }),
    staffItems(null, first, last, limit),
    crewItems(null, first, last, limit),
  ]);
  const crewPeople = crew.size ? await prisma.crew.findMany({ where: { id: { in: [...crew.keys()] } }, select: { id: true, name: true, discipline: true, company: true }, orderBy: { name: "asc" } }) : [];
  return NextResponse.json({
    days, weeks, today: new Date().toISOString().slice(0, 10),
    staff: people.map(p => ({ id: p.id, name: p.name, color: p.color, company: p.homeEntity ? { id: p.homeEntity.id, name: p.homeEntity.shortName ?? p.homeEntity.name } : null, items: staff.get(p.id) ?? [] })),
    crew: crewPeople.map(c => ({ id: c.id, name: c.name, sub: [c.discipline, c.company].filter(Boolean).join(" · "), items: crew.get(c.id) ?? [] })),
  });
}
