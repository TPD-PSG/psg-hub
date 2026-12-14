// Workshop materials suppliers (14 Dec 2026): GET ?type= lists materials suppliers, nearest the
// Stoke workshop first (miles from their address's postcode, as the crow flies). Anyone signed in
// who can see suppliers.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { whereAre } from "@/lib/geo";
import { milesBetween, postcodeIn } from "@/lib/geoCore";
import { WORKSHOP_POSTCODE, isMaterialsSupplier, materialTypesOf } from "@/lib/workshopMaterialsCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await auth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const type = req.nextUrl.searchParams.get("type") || null;
  const rows = await prisma.supplier.findMany({
    where: { OR: [{ category: "materials" }, { materialTypes: { not: null } }] },
    select: { id: true, name: true, category: true, materialTypes: true, deliveryNote: true, contactName: true, phone: true, email: true, website: true, address: true, preferred: true, accountRef: true, twsAccountRef: true },
    orderBy: { name: "asc" },
  });
  const list = rows.filter(isMaterialsSupplier).filter(s => !type || materialTypesOf(s.materialTypes).includes(type));
  const geo = await whereAre([WORKSHOP_POSTCODE, ...list.map(s => postcodeIn(s.address))]);
  const home = geo.get(WORKSHOP_POSTCODE);
  const out = list.map(s => {
    const pc = postcodeIn(s.address); const ll = pc ? geo.get(pc) : undefined;
    return { ...s, types: materialTypesOf(s.materialTypes), postcode: pc, miles: home && ll ? Math.round(milesBetween(home, ll) * 10) / 10 : null };
  }).sort((a, b) => (a.miles ?? 1e9) - (b.miles ?? 1e9) || Number(b.preferred) - Number(a.preferred) || a.name.localeCompare(b.name));
  return NextResponse.json({ workshop: WORKSHOP_POSTCODE, located: !!home, suppliers: out });
}
