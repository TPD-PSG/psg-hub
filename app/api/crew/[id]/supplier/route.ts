// Replacing TeamTrack, stage 1b (7 Dec 2026): link a person to the supplier record Finance pays them
// through, so their bank details live in one place (Finance's, encrypted). PUT { supplierId } links an
// existing supplier, { create: true } makes one in their name (or their company's), { supplierId: null }
// unlinks. Admins and the Finance people named in Admin only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { privateAccess } from "@/lib/crewPrivateCore";
import { namedViewers } from "@/lib/crewPrivate";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string };
  const userId = Number(u.id);
  if (privateAccess({ role: u.role ?? "", id: userId }, await namedViewers(), false) !== "all") return NextResponse.json({ error: "Only directors and the Finance people named in Admin can do this" }, { status: 403 });
  const crewId = Number((await params).id);
  const crew = Number.isInteger(crewId) ? await prisma.crew.findUnique({ where: { id: crewId } }) : null;
  if (!crew) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));

  let supplierId: number | null;
  if (body.create === true) {
    const s = await prisma.supplier.create({ data: { name: crew.company || crew.name, category: crew.workerType === "freelancer" ? "freelancer" : "other", email: crew.email, phone: crew.phone, contactName: crew.company ? crew.name : null, notes: `Paid through the crew directory (${crew.name}).` } });
    supplierId = s.id;
  } else if (body.supplierId === null) {
    supplierId = null;
  } else {
    const id = Number(body.supplierId);
    if (!Number.isInteger(id) || !(await prisma.supplier.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Pick a supplier" }, { status: 400 });
    const taken = await prisma.crew.findFirst({ where: { supplierId: id, NOT: { id: crewId } }, select: { name: true } });
    if (taken) return NextResponse.json({ error: `That supplier is already linked to ${taken.name}` }, { status: 409 });
    supplierId = id;
  }
  const saved = await prisma.crew.update({ where: { id: crewId }, data: { supplierId }, select: { supplier: { select: { id: true, name: true } } } });
  return NextResponse.json({ supplier: saved.supplier });
}
