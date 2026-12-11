// Emailed invoices: a freelancer's bookings (?crewId=), when the checker picks them by hand. Finance only.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff, crewBookings } from "@/lib/emailedInvoices";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const q = new URL(req.url).searchParams;
  const id = Number(q.get("crewId"));
  const invoiceId = Number(q.get("invoiceId"));
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Choose the freelancer" }, { status: 400 });
  return NextResponse.json({ bookings: await crewBookings(id, Number.isInteger(invoiceId) && invoiceId > 0 ? invoiceId : null) });
}
