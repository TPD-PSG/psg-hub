// Crewing in the Rentals & Crew space (7 Dec 2026): the crewing home's to-dos, clashes and who's
// working this week. Staff in the space only.
import { NextResponse } from "next/server";
import { staffInRentals } from "@/lib/rentalAccess";
import { crewHome } from "@/lib/crewHome";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  return NextResponse.json(await crewHome());
}
