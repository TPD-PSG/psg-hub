// Events stage 2.1: add a certificate to an events supplier.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { canEditSuppliers, readCertificate } from "@/lib/eventSuppliers";

export async function POST(req: NextRequest, { params }: { params: Promise<{ sid: string }> }) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditSuppliers(v.eventsRole)) return NextResponse.json({ error: "Only the events team can change certificates" }, { status: 403 });
  const supplierId = Number((await params).sid) || 0;
  if (!(await prisma.supplier.findFirst({ where: { id: supplierId, eventsStatus: { not: null } }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const f = readCertificate((await req.json().catch(() => ({}))) ?? {}, false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  return NextResponse.json(await prisma.supplierCertificate.create({ data: { supplierId, kind: f.kind!, reference: f.reference ?? null, receivedAt: f.receivedAt ?? null, expiresAt: f.expiresAt ?? null, windLimitMph: f.windLimitMph ?? null, notes: f.notes ?? null } }), { status: 201 });
}
