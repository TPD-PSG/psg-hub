// Phone apps stage 5 (9 Dec 2026): everything waiting on you to approve, in one list for the app's
// Approve tab: supplier invoices (budget owner), POs and staff expenses (Finance), crew expenses
// (Crewing or Finance), holiday requests (their approver) and worked times on your crew bookings.
// Approving and querying go through each one's own Hub route, with its own checks.
import { NextResponse } from "next/server";
import { approveLists, staffViewer } from "@/lib/staffApp";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await staffViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return NextResponse.json(await approveLists(v));
}
