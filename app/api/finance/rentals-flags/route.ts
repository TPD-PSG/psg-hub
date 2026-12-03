// Finance → Rentals & Crew (3 Dec 2026): what the rentals spaces have flagged to invoice or pay.
// Needs the Finance module (proxy); only the companies the person can see.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { myCompanyLimit, entityWhere } from "@/lib/companyScope";
import { FLAG_OUT } from "@/lib/financeFlags";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await auth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const flags = await prisma.financeFlag.findMany({
    where: entityWhere(await myCompanyLimit()),
    orderBy: [{ status: "desc" }, { flaggedAt: "asc" }], // open first, oldest first
    include: FLAG_OUT,
  });
  return NextResponse.json(flags);
}
