// Crew capacity for a quote's crew lines (8 Dec 2026): who in the crew directory is free for each role
// on each day, and what other bookings still want. POST, as the lines come from the form unsaved.
import { NextResponse } from "next/server";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { crewCapacity, readCapacityLines } from "@/lib/crewCapacity";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const lines = readCapacityLines(b?.lines);
  if ("error" in lines) return bad(lines.error);
  const hireId = Number(b?.hireId);
  return NextResponse.json({ rows: await crewCapacity(lines, { hireId: Number.isInteger(hireId) && hireId > 0 ? hireId : null }) });
}
