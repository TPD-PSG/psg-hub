// Replacing TeamTrack, stage 2d (7 Dec 2026): the info pack on someone's private link, once they're
// booked (confirmed onwards). The page makes the PDF. No rates, costs, emails or crew phone numbers.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { inPack } from "@/lib/crewInfoPackCore";
import { packFor } from "@/lib/crewInfoPack";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const k = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await prisma.crewPlanPick.findUnique({ where: { token }, select: { planId: true, status: true, plan: { select: { status: true } } } }) : null;
  if (!k || !inPack(k.status) || k.plan.status === "cancelled") return NextResponse.json({ error: "The info pack is ready once you're booked" }, { status: 404 });
  const pack = await packFor(k.planId);
  return pack ? NextResponse.json(pack) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
