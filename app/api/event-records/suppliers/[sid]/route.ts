// Events stage 2.1: one supplier in the events directory — its certificates, ratings and past events; change
// its events status or what it supplies (status null takes it off the events list; it stays in the register).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { canEditSuppliers, readSupplierFields, supplierDirectory } from "@/lib/eventSuppliers";

async function one(id: number) {
  const row = (await supplierDirectory()).find(s => s.id === id);
  if (!row) return null;
  const past = await prisma.eventBooking.findMany({
    where: { supplierId: id, status: { not: "cancelled" } },
    select: { what: true, amount: true, eventRecord: { select: { id: true, liveStart: true, production: { select: { name: true } } } } },
    orderBy: { createdAt: "desc" }, take: 30,
  });
  return { ...row, past: past.map(p => ({ eventId: p.eventRecord.id, event: p.eventRecord.production.name, liveStart: p.eventRecord.liveStart, what: p.what, amount: p.amount })) };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ sid: string }> }) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "The supplier directory is for the events team" }, { status: 403 });
  const got = await one(Number((await params).sid) || 0);
  return got ? NextResponse.json(got) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ sid: string }> }) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditSuppliers(v.eventsRole)) return NextResponse.json({ error: "Only the events team can change the supplier directory" }, { status: 403 });
  const id = Number((await params).sid) || 0;
  if (!(await prisma.supplier.findFirst({ where: { id, eventsStatus: { not: null } }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const f = readSupplierFields((await req.json().catch(() => ({}))) ?? {});
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  await prisma.supplier.update({ where: { id }, data: f });
  if (f.eventsStatus === null) return NextResponse.json({ ok: true, removed: true });
  return NextResponse.json(await one(id));
}
