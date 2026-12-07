// Puts a tour's stops in date order, numbered 1, 2, 3… (roadmap, Tom, 7 Dec 2026): for tours whose
// stops were added out of order before numbers followed the dates.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { renumberStops } from "@/lib/tourStopNumbers";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  return NextResponse.json({ changed: await renumberStops(Number(id)) });
}
