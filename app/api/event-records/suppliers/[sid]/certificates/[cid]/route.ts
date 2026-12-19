// Events stage 2.1: change or remove a supplier's certificate.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { canEditSuppliers, readCertificate } from "@/lib/eventSuppliers";

async function load(params: Promise<{ sid: string; cid: string }>) {
  const v = await eventsViewer();
  if ("error" in v) return v;
  if (!canEditSuppliers(v.eventsRole)) return { error: NextResponse.json({ error: "Only the events team can change certificates" }, { status: 403 }) };
  const { sid, cid } = await params;
  const c = await prisma.supplierCertificate.findFirst({ where: { id: Number(cid) || 0, supplierId: Number(sid) || 0 } });
  return c ? { c } : { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ sid: string; cid: string }> }) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const f = readCertificate((await req.json().catch(() => ({}))) ?? {}, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  return NextResponse.json(await prisma.supplierCertificate.update({ where: { id: got.c.id }, data: f }));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ sid: string; cid: string }> }) {
  const got = await load(params);
  if ("error" in got) return got.error;
  await prisma.supplierCertificate.delete({ where: { id: got.c.id } });
  return NextResponse.json({ ok: true });
}
