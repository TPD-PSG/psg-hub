// Crew app (stage 3a, 7 Dec 2026): the signed-in crew login's own details for the Me tab.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewAppUser } from "@/lib/crewApp";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const c = await prisma.crew.findUnique({ where: { id: u.crew.id }, select: { name: true, email: true, phone: true, discipline: true, workerType: true, user: { select: { email: true } } } });
  return NextResponse.json({ name: c?.name, email: c?.user?.email ?? c?.email ?? null, phone: c?.phone ?? null, discipline: c?.discipline ?? null, type: c?.workerType ?? "freelancer" });
}
