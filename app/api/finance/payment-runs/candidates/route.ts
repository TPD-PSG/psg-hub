// What could go on a payment run (6 Dec 2026): approved, unpaid supplier invoices not already on a
// draft run, with those due by the pay date ticked. Also how much is still waiting for approval.
// GET ?payOn=YYYY-MM-DD & entityId=
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { toDate } from "@/lib/parse";
import { candidates, bankAccounts } from "@/lib/paymentRuns";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const p = req.nextUrl.searchParams;
  const entityId = Number(p.get("entityId")) > 0 ? Number(p.get("entityId")) : null;
  return NextResponse.json({ ...(await candidates(entityId, toDate(p.get("payOn")) ?? new Date())), accounts: await bankAccounts() });
}
