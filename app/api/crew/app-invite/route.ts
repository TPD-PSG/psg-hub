// Crew app: invite several people at once from the crew directory list (11 Dec 2026). Each one goes
// through the same invite as their profile's Crew app box; anyone who already has the app or has no
// email is skipped with the reason.
import { NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { inviteCrew } from "@/lib/crewApp";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "You can't change crew" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(Number).filter(Number.isInteger))] as number[] : [];
  if (!ids.length) return NextResponse.json({ error: "Tick the people to invite" }, { status: 400 });
  if (ids.length > 100) return NextResponse.json({ error: "Invite up to 100 people at a time" }, { status: 400 });
  const people = await prisma.crew.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  const results = [];
  for (const p of people) {
    const r = await inviteCrew(p.id);
    results.push("error" in r ? { id: p.id, name: p.name, ok: false, error: r.error } : { id: p.id, name: p.name, ok: true, linked: r.linked, emailed: r.emailed, link: r.link });
  }
  return NextResponse.json({ results });
}
