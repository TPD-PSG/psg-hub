// Emailed invoices: a freelancer's bookings (?crewId=), when the checker picks them by hand. Finance only.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff, crewBookings } from "@/lib/emailedInvoices";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = Number(new URL(req.url).searchParams.get("crewId"));
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Choose the freelancer" }, { status: 400 });
  return NextResponse.json({ bookings: await crewBookings(id) });
}
