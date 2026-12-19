// Events stage 2.1: the events supplier directory. GET lists it (everyone in the events team but crew);
// ?find= looks up suppliers already in the Hub's register to add. POST adds one to the events list, or
// sets up a new supplier in the register (events lead, PM, director).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { audit } from "@/lib/audit";
import { canEditSuppliers, readSupplierFields, supplierDirectory } from "@/lib/eventSuppliers";

const CATEGORIES = ["venue", "contractor", "equipment", "transport", "catering", "marketing", "legal", "insurance", "other"];

export async function GET(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "The supplier directory is for the events team" }, { status: 403 });
  const find = req.nextUrl.searchParams.get("find");
  if (find !== null) {
    const q = find.trim();
    const found = await prisma.supplier.findMany({ where: q ? { name: { contains: q } } : {}, select: { id: true, name: true, category: true, eventsStatus: true }, orderBy: [{ preferred: "desc" }, { name: "asc" }], take: 20 });
    return NextResponse.json({ found });
  }
  return NextResponse.json({ suppliers: await supplierDirectory(), canEdit: canEditSuppliers(v.eventsRole) });
}

/** { supplierId, status, what } adds a register supplier; { name, category, contactName, email, phone, status, what } sets up a new one. */
export async function POST(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditSuppliers(v.eventsRole)) return NextResponse.json({ error: "Only the events team can change the supplier directory" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) ?? {};
  const f = readSupplierFields({ status: body.status ?? "approved", what: body.what });
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if (!f.eventsStatus) return NextResponse.json({ error: "Choose a status" }, { status: 400 });
  let id: number;
  if (body.supplierId) {
    const s = await prisma.supplier.findUnique({ where: { id: Number(body.supplierId) || 0 }, select: { id: true } });
    if (!s) return NextResponse.json({ error: "That supplier isn't in the Hub" }, { status: 404 });
    id = (await prisma.supplier.update({ where: { id: s.id }, data: f })).id;
  } else {
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
    if (!name) return NextResponse.json({ error: "Give the supplier's name" }, { status: 400 });
    const same = await prisma.supplier.findFirst({ where: { name }, select: { id: true } });
    if (same) return NextResponse.json({ error: `${name} is already in the Hub: add it from the list instead` }, { status: 409 });
    const str = (x: unknown, n = 120) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);
    id = (await prisma.supplier.create({ data: { name, category: CATEGORIES.includes(body.category) ? body.category : "other", contactName: str(body.contactName), email: str(body.email), phone: str(body.phone, 40), ...f } })).id;
    await audit({ area: "productions", action: "supplier added from Events", targetType: "entity", targetId: null, label: name });
  }
  const list = await supplierDirectory();
  return NextResponse.json(list.find(s => s.id === id), { status: 201 });
}
