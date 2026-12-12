// Finance → Rentals & Crew (3 Dec 2026): what the rentals spaces have flagged to invoice or pay.
// Needs the Finance module (proxy); only the companies the person can see.
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { myCompanyLimit, entityWhere } from "@/lib/companyScope";
import { FLAG_OUT } from "@/lib/financeFlags";

export const dynamic = "force-dynamic";

// ?tws=1: the TWS builds flagged to invoice (Finance › Invoices › TWS, 12 Dec 2026); else everything else
export async function GET(req: Request) {
  const fin = await requireFinanceStaff(); // Finance only, checked here as well as at the door (6 Dec 2026)
  if ("error" in fin) return fin.error;
  if (!(await auth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const flags = await prisma.financeFlag.findMany({
    where: { AND: [entityWhere(await myCompanyLimit()), new URL(req.url).searchParams.get("tws") === "1" ? { kind: "tws_invoice" } : { kind: { not: "tws_invoice" } }] },
    orderBy: [{ status: "desc" }, { flaggedAt: "asc" }], // open first, oldest first
    include: FLAG_OUT,
  });
  return NextResponse.json(flags);
}
