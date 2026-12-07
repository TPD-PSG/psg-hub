// Replacing TeamTrack, TWS stage part c (7 Dec 2026): send a build booking as an offer to the person's
// crew app, to accept week by week. PSG staff who can open the workshop.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForWorkshop, staffingFor } from "@/lib/staffServer";
import { sendOffer } from "@/lib/twsOffers";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const b = /^\d+$/.test(id) ? await prisma.buildStaff.findUnique({ where: { id: Number(id) }, select: { id: true, jobId: true, job: { select: { entityId: true } } } }) : null;
  if (!b?.job.entityId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(b.job.entityId);
  if ("error" in who) return who.error;
  const r = await sendOffer(b.id, who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ...(await staffingFor(b.jobId)), sent: r });
}
