// Finance › Projections (13 Dec 2026): what the Monday warning would say today (nothing is sent).
import { NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { alertsNow } from "@/lib/projectionsAlerts";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  return NextResponse.json({ items: await alertsNow() });
}
