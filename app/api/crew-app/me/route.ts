// Crew app (stage 3a, 7 Dec 2026): the signed-in crew login's own details for the Me tab; PATCH their home postcode.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewAppUser } from "@/lib/crewApp";
import { readPostcode, postcodeInText } from "@/lib/crewExpensesCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const c = await prisma.crew.findUnique({ where: { id: u.crew.id }, select: { name: true, email: true, phone: true, discipline: true, workerType: true, homePostcode: true, supplier: { select: { address: true } }, user: { select: { email: true } } } });
  return NextResponse.json({ name: c?.name, email: c?.user?.email ?? c?.email ?? null, phone: c?.phone ?? null, discipline: c?.discipline ?? null, type: c?.workerType ?? "freelancer", homePostcode: c?.homePostcode ?? null, supplierPostcode: postcodeInText(c?.supplier?.address) });
}

/** Their home postcode (11 Dec 2026), for "Home (SW19)" on the expenses sheet. Full or just the first part. */
export async function PATCH(req: Request) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const pc = readPostcode(b.homePostcode);
  if (pc === null) return NextResponse.json({ error: "That isn't a postcode: put it like SW19 1AA" }, { status: 400 });
  await prisma.crew.update({ where: { id: u.crew.id }, data: { homePostcode: pc || null } });
  return NextResponse.json({ homePostcode: pc || null });
}
