// Replacing TeamTrack, TWS stage part c (7 Dec 2026): answer a workshop offer, week by week
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewAppUser } from "@/lib/crewApp";
import { answerOffer, myWorkshopJobs } from "@/lib/twsOffers";
import { readWeekAnswers } from "@/lib/twsOfferCore";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await crewAppUser();
  if ("error" in me) return me.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const weeks = await prisma.buildStaffWeek.findMany({ where: { bookingId: id, booking: { profile: { crewId: me.crew.id } } }, select: { monday: true } });
  if (!weeks.length) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const a = readWeekAnswers(await req.json().catch(() => ({})), weeks.map(w => w.monday.toISOString().slice(0, 10)));
  if ("error" in a) return NextResponse.json({ error: a.error }, { status: 400 });
  const r = await answerOffer(me.crew.id, id, a.data);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ answer: r.state, jobs: await myWorkshopJobs(me.crew.id) });
}
