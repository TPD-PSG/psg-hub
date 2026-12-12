// A rentals space's kit, packages and hires (PSG Rentals & Crew, replacing Flex).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, ownedFor } from "@/lib/rentalAccess";
import { holdsKit, hireTotals, datedLines, dayOf, feesFirstOf } from "@/lib/rentals";

// A crew job's fees before the job (12 Dec 2026), for the list: due first? flagged? invoiced? paid?
function feesOut(h: { kind: string; feesFirst: boolean | null }, client: { creditTerms: string } | null, flags: { kind: string; netAmount: number; status: string; paidAt: Date | null }[]) {
  const f = flags.find(x => x.kind === "fees");
  if (!f && !feesFirstOf({ ...h, client })) return null;
  return { net: f?.netAmount ?? null, invoiced: f?.status === "done", paid: !!f?.paidAt };
}

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const { space, user } = s;
  const now = new Date();
  const [products, unitRows, packages, hires, productions] = await Promise.all([
    prisma.rentalProduct.findMany({ where: { entityId: space.id, archived: false }, orderBy: { name: "asc" }, omit: { photoData: true }, include: { accessories: { where: { accessory: { archived: false } }, orderBy: { sortOrder: "asc" }, select: { accessoryId: true, quantity: true } } } }),
    prisma.rentalUnit.groupBy({ by: ["productId", "status"], where: { product: { entityId: space.id } }, _count: true }),
    prisma.rentalPackage.findMany({ where: { entityId: space.id, archived: false }, include: { items: { include: { product: { select: { id: true, name: true } } } } }, orderBy: { name: "asc" } }),
    prisma.rentalHire.findMany({
      // Live ones, anything back in the last 30 days, and anything back but not yet sent to Finance to
      // invoice, however old (12 Dec 2026: older crew jobs moved to Done mustn't drop off the list)
      where: { entityId: space.id, OR: [{ status: { in: ["quote", "confirmed", "out"] } }, { returnDate: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
        { status: "returned", invoiceId: null, financeFlags: { none: { kind: { in: ["invoice", "fees"] } } } }] },
      include: { lines: { select: { productId: true, quantity: true, dayRate: true, weekRate: true, unitPrice: true, discountPct: true, sectionId: true, rateBasis: true } }, charges: { select: { quantity: true, unitPrice: true, sectionId: true } }, sections: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true, outDate: true, returnDate: true, chargeDays: true, chargeWeeks: true } }, production: { select: { id: true, name: true } }, invoice: { select: { id: true, status: true } }, financeFlags: { where: { kind: { in: ["invoice", "fees"] } }, select: { kind: true, netAmount: true, status: true, paidAt: true } }, client: { select: { creditTerms: true } } },
      orderBy: { outDate: "asc" }, take: 300,
    }),
    prisma.production.findMany({ where: { archived: false }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const clients = await prisma.client.findMany({ select: { id: true, name: true, billingEmail: true, billingAddress: true, address: true, creditTerms: true }, orderBy: { name: "asc" } });
  const owned = await ownedFor(space.id);
  const counts = new Map<number, Record<string, number>>();
  for (const r of unitRows) counts.set(r.productId, { ...(counts.get(r.productId) ?? {}), [r.status]: r._count });
  // Held right now by hires out today
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const heldToday = new Map<number, number>();
  for (const h of hires) {
    if (!holdsKit(h.status)) continue;
    for (const l of datedLines(h, h.lines)) if (dayOf(l.outDate) <= today && dayOf(l.returnDate) >= today) heldToday.set(l.productId, (heldToday.get(l.productId) ?? 0) + l.quantity);
  }
  return NextResponse.json({
    space, isAdmin: user.role === "admin",
    products: products.map(p => {
      const c = counts.get(p.id) ?? {};
      const total = Object.values(c).reduce((a, b) => a + b, 0);
      const { accessories, ...rest } = p;
      return { ...rest, accessories: accessories.map(x => ({ productId: x.accessoryId, quantity: x.quantity })), units: { total, available: owned.get(p.id) ?? 0, repair: c.repair ?? 0, lost: c.lost ?? 0, retired: c.retired ?? 0 }, outToday: heldToday.get(p.id) ?? 0 };
    }),
    packages,
    hires: hires.map(({ lines, charges, sections, financeFlags, client, ...h }) => ({ ...h, invoiceFlagged: financeFlags.some(f => f.kind === "invoice"), fees: feesOut(h, client, financeFlags), items: lines.reduce((a, l) => a + l.quantity, 0), sections: sections.length, net: hireTotals({ ...h, lines, charges, sections }).net })),
    productions, clients,
  });
}
