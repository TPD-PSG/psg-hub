import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { propertyIdOf, FIRST_PROPERTY_ID } from "@/lib/propertyId";

// GET ?id=: one property, with the list of all of them for the picker (18 Dec 2026: Cameo House as well as
// Cockshute). POST { name, address }: add a property. PATCH { id, name?, address?, notes? }: change one. Admins only change.
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const isAdmin = (session.user as { role?: string } | undefined)?.role === "admin";
  const PROPERTY_ID = await propertyIdOf(req.nextUrl.searchParams.get("id"));
  if (!PROPERTY_ID) return NextResponse.json({ error: "That property isn't in the Hub" }, { status: 404 });

  const property = await prisma.property.findUnique({
    where: { id: PROPERTY_ID },
    include: {
      contacts: { orderBy: { createdAt: "asc" } },
      documents: { orderBy: { expiryDate: "asc" } },
      maintenance: { orderBy: { createdAt: "desc" } },
      rent: true,
      keys: { orderBy: { createdAt: "asc" } },
      alarms: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!property) {
    // Auto-create the property record on first access
    const created = await prisma.property.create({
      data: { id: FIRST_PROPERTY_ID, name: "Cockshute Industrial Estate" },
      include: {
        contacts: true,
        documents: true,
        maintenance: true,
        rent: true,
        keys: true,
        alarms: true,
      },
    });
    return NextResponse.json({ ...forViewer(created, isAdmin), properties: await list() });
  }
  return NextResponse.json({ ...forViewer(property, isAdmin), properties: await list() });
}

const list = () => prisma.property.findMany({ orderBy: { id: "asc" }, select: { id: true, name: true } });
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

async function admin() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as { role?: string } | undefined)?.role !== "admin") return NextResponse.json({ error: "Only an admin can add or change properties" }, { status: 403 });
  return null;
}

export async function POST(req: NextRequest) {
  const no = await admin();
  if (no) return no;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const name = text(b.name, 120);
  if (!name) return NextResponse.json({ error: "Give the property a name" }, { status: 400 });
  if (!(await prisma.property.findUnique({ where: { id: FIRST_PROPERTY_ID } }))) await prisma.property.create({ data: { id: FIRST_PROPERTY_ID, name: "Cockshute Industrial Estate" } });
  const p = await prisma.property.create({ data: { name, address: text(b.address, 500) } });
  return NextResponse.json({ id: p.id }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const no = await admin();
  if (no) return no;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const id = await propertyIdOf(b.id);
  if (!id || !(await prisma.property.findUnique({ where: { id } }))) return NextResponse.json({ error: "That property isn't in the Hub" }, { status: 404 });
  if ("name" in b && !text(b.name, 120)) return NextResponse.json({ error: "Give the property a name" }, { status: 400 });
  await prisma.property.update({ where: { id }, data: { ...("name" in b ? { name: text(b.name, 120)! } : {}), ...("address" in b ? { address: text(b.address, 500) } : {}), ...("notes" in b ? { notes: text(b.notes, 4000) } : {}) } });
  return NextResponse.json({ ok: true });
}

// Alarm codes are for admins only (Toby, 28 Nov 2026): everyone else sees the alarm records
// (name, zones, monitoring company, keyholders) without the code, and can't change them
function forViewer<T extends { alarms: { code: string | null }[] }>(p: T, isAdmin: boolean) {
  return { ...p, alarmAdmin: isAdmin, alarms: isAdmin ? p.alarms : p.alarms.map(a => ({ ...a, code: null, codeHidden: !!a.code })) };
}
