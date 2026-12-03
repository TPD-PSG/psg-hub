// Move kit to a place by scanning: POST { place: <id or label code>, barcode }. A case brings
// everything packed in it. Scanning a place's label as the barcode just says which place it is.
import { NextResponse } from "next/server";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { findPlace, moveUnit, LOC_PREFIX } from "@/lib/rentalStock";
import { cleanBarcode } from "@/lib/rentals";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const code = cleanBarcode(b.barcode);
  if (code.startsWith(LOC_PREFIX)) {
    const p = await findPlace(s.space.id, code);
    if (p) return NextResponse.json({ place: p, message: `Moving kit to ${p.site.name} · ${p.name}` });
  }
  const place = await findPlace(s.space.id, b.place);
  if (!place) return bad("Scan or pick the place the kit's going to first");
  const r = await moveUnit(s.space.id, code, place);
  if (!r.ok) return NextResponse.json({ error: r.message }, { status: r.status });
  return NextResponse.json({ message: r.already ? `${r.message} (already there)` : r.message, moved: r.moved });
}
