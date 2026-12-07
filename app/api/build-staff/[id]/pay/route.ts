// Replacing TeamTrack, TWS stage part d (7 Dec 2026): how a TWS booking is paid (day rate × days
// worked, or week rate per full week). Workshop managers set it; the TWS PO is re-raised to match.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForWorkshop, staffingFor } from "@/lib/staffServer";
import { setPayBasis } from "@/lib/twsPay";
import { readBasis } from "@/lib/twsPayCore";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const b = /^\d+$/.test(id) ? await prisma.buildStaff.findUnique({ where: { id: Number(id) }, select: { id: true, jobId: true, job: { select: { entityId: true } } } }) : null;
  if (!b?.job.entityId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const who = await staffForWorkshop(b.job.entityId);
  if ("error" in who) return who.error;
  if (!who.rates) return NextResponse.json({ error: "Only workshop managers set how people are paid" }, { status: 403 });
  const basis = readBasis((await req.json().catch(() => ({}))).basis);
  if (!basis) return NextResponse.json({ error: "Pay is by day or by week" }, { status: 400 });
  const r = await setPayBasis(b.id, basis);
  return NextResponse.json({ ...(await staffingFor(b.jobId)), po: r });
}
