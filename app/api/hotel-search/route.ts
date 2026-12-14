// Find a hotel on Google (8 Dec 2026, Toby), for the Hotels directory and crew booking accommodation.
// GET ?q=premier inn wimbledon → up to 8 places to stay; GET ?placeId=… → that one as a hotel (name,
// address, town, postcode, phone, website). PSG staff only. Without a Google key it says so.
// &kind=venue or &kind=supplier (14 Dec 2026): any place, for the Venues and Suppliers directories.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { cleanQuery, isPlaceId } from "@/lib/googlePlacesCore";
import { hotelFromGoogle, placesConfigured, searchPlaces } from "@/lib/googlePlaces";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const asked = sp.get("kind");
  const kind = asked === "venue" || asked === "supplier" ? "venue" : "hotel"; // venue: any place
  const what = asked === "supplier" ? "supplier" : kind;
  if (!placesConfigured()) return NextResponse.json({ error: `Finding ${what}s on Google isn't switched on yet. Add the ${what} by hand for now.`, configured: false }, { status: 503 });
  try {
    const placeId = sp.get("placeId");
    if (placeId != null) {
      if (!isPlaceId(placeId)) return NextResponse.json({ error: "That isn't a Google place" }, { status: 400 });
      const hotel = await hotelFromGoogle(placeId);
      return hotel ? NextResponse.json({ hotel }) : NextResponse.json({ error: "Google didn't find that place" }, { status: 404 });
    }
    const q = cleanQuery(sp.get("q"));
    if (!q) return NextResponse.json({ error: asked === "supplier" ? "Type at least 2 letters, e.g. Travis Perkins Stoke" : kind === "venue" ? "Type at least 2 letters, e.g. Grand Theatre Blackpool" : "Type at least 2 letters, e.g. Premier Inn Wimbledon" }, { status: 400 });
    return NextResponse.json({ results: await searchPlaces(q, kind) });
  } catch {
    return NextResponse.json({ error: `Couldn't reach Google just now. Try again, or add the ${what} by hand.` }, { status: 502 });
  }
}
