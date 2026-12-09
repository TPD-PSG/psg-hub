// Phone apps stage 7 (9 Dec 2026): marketing waiting for my sign-off. Approving uses the Marketing routes.
import { NextResponse } from "next/server";
import { officeViewer, marketingWaiting } from "@/lib/staffOffice";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await officeViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return NextResponse.json(await marketingWaiting(v));
}
