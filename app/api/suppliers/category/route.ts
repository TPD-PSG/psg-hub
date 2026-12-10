// Set the category of several suppliers at once (10 Dec 2026): imported suppliers all arrive as "Other".
// POST { ids: number[], category }. Admins and staff with the Suppliers tick.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canEditSuppliers } from "@/lib/permissions";
import { SUPPLIER_CATEGORIES } from "@/lib/supplierName";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const who = session.user as { role?: string; permissions?: string | null };
  if (!canEditSuppliers(who.role, who.permissions)) return NextResponse.json({ error: "You need the Suppliers section to change suppliers" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as { ids?: unknown; category?: unknown };
  const ids = Array.isArray(b.ids) ? Array.from(new Set(b.ids.map(Number).filter(n => Number.isInteger(n) && n > 0))) : [];
  if (!ids.length) return NextResponse.json({ error: "Tick the suppliers to change" }, { status: 400 });
  if (ids.length > 2000) return NextResponse.json({ error: "Change up to 2,000 at a time" }, { status: 400 });
  if (typeof b.category !== "string" || !(SUPPLIER_CATEGORIES as readonly string[]).includes(b.category)) return NextResponse.json({ error: "Pick a category" }, { status: 400 });
  const r = await prisma.supplier.updateMany({ where: { id: { in: ids } }, data: { category: b.category } });
  return NextResponse.json({ updated: r.count });
}
