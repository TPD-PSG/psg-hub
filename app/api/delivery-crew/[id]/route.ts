// A build's loading crew member on the Delivery dashboard: PATCH changes it, DELETE removes it (PSG staff).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";
import { deliveryView } from "@/lib/deliveryServer";
import { crewFields } from "@/lib/delivery";

async function open(id: string) {
  const row = /^\d+$/.test(id) ? await prisma.deliveryCrew.findUnique({ where: { id: Number(id) } }) : null;
  if (!row) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const w = await workerFor(row.jobId);
  if ("error" in w) return w;
  if (!w.staff) return { error: NextResponse.json({ error: "PSG staff plan the delivery" }, { status: 403 }) };
  return { w, row };
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  const f = crewFields(await req.json().catch(() => ({})), false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  await prisma.deliveryCrew.update({ where: { id: o.row.id }, data: f.data });
  return NextResponse.json(await deliveryView(o.w));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  await prisma.deliveryCrew.delete({ where: { id: o.row.id } });
  return NextResponse.json(await deliveryView(o.w));
}
