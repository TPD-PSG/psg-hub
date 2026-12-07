// Crew app (stage 4b part 3, 7 Dec 2026): their own self-billed invoices, with the lines, to see and
// download as a PDF (the page makes it). Crew logins only.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewAppUser } from "@/lib/crewApp";
import { mySelfBills } from "@/lib/selfBills";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const sig = await prisma.crewSelfBillAgreement.findFirst({ where: { crewId: u.crew.id }, orderBy: { signedAt: "desc" }, select: { vatNumber: true, vatRegistered: true } });
  return NextResponse.json({ name: u.crew.name, vatNumber: sig?.vatRegistered ? sig.vatNumber : null, bills: await mySelfBills(u.crew.id) });
}
