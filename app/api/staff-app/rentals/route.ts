// Phone apps stage 7 (9 Dec 2026): hires to scan out or in, by rentals space. Scanning uses the hire's own scan route.
import { NextResponse } from "next/server";
import { officeViewer, rentalsToScan } from "@/lib/staffOffice";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await officeViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return NextResponse.json(await rentalsToScan(v));
}
