// Rentals website stage 6 (11 Dec 2026): Night Run sends its upcoming trips that have spare space for
// rental kit, as one full list each time (a trip missing from it is switched off). Night Run's own
// sync token, as for venues. PUT { trips: [{ id, date: "YYYY-MM-DD", town, postcode?, fromTown?, note? }] }
import { NextRequest, NextResponse } from "next/server";
import { guard, bad, readJson } from "@/lib/night-run-sync";
import { parseTrips } from "@/lib/rentalVansCore";
import { saveTrips } from "@/lib/rentalVans";
import { pingRentalsSites } from "@/lib/rentalsWeb";

export async function PUT(req: NextRequest) {
  const denied = guard(req);
  if (denied) return denied;
  const json = await readJson(req);
  if (!json.ok) return bad("Body must be a JSON object");
  const p = parseTrips(json.body);
  if ("error" in p) return bad(p.error);
  const r = await saveTrips(p.trips);
  pingRentalsSites(); // the website shows the change straight away
  return NextResponse.json(r);
}
