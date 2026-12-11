// Offer prices for a hire in the Hub (stage 4): ?out=YYYY-MM-DD&back=YYYY-MM-DD → { pcts: { productId: % } }
// for approved offers the hire sits within. The quote builder offers to apply them.
import { NextResponse } from "next/server";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { liveOffers } from "@/lib/rentalOffers";
import { offerPctFor } from "@/lib/rentalOffersCore";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const u = new URL(req.url);
  const out = u.searchParams.get("out") ?? "", back = u.searchParams.get("back") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out) || !/^\d{4}-\d{2}-\d{2}$/.test(back)) return bad("Dates needed");
  const offers = await liveOffers(s.space.id);
  const ids = [...new Set(offers.flatMap(o => o.items.map(i => i.productId)))];
  const pcts: Record<number, number> = {};
  for (const id of ids) { const p = offerPctFor(offers, id, out, back); if (p != null) pcts[id] = p; }
  return NextResponse.json({ pcts });
}
