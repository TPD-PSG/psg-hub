// "Send what's due now" (admins): the live server does this every minute; this is for checking straight away.
import { NextResponse } from "next/server";
import { staffInRentals } from "@/lib/rentalAccess";
import { runRentalEmails } from "@/lib/rentalEmail";

export async function POST(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  if (s.user.role !== "admin") return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  return NextResponse.json(await runRentalEmails());
}
