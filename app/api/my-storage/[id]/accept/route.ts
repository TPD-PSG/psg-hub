// Storage, stage 2 (9 Dec 2026): a client accepts a storage quote from their login. The team confirms it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientViewer } from "@/lib/clientPortal";
import { clientStorage, tellStorageTeam } from "@/lib/storageBookingServer";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await clientViewer();
  if ("error" in v) return v.error;
  const raw = (await params).id;
  const id = /^\d+$/.test(raw) ? Number(raw) : 0;
  const body = (await req.json().catch(() => ({}))) as { agree?: unknown };
  if (body.agree !== true) return NextResponse.json({ error: "Tick that you agree to the storage terms" }, { status: 400 });
  const b = id ? await prisma.storageBooking.findFirst({ where: { id, clientId: v.clientId }, select: { id: true, number: true, status: true } }) : null;
  if (!b || ["pencil", "cancelled"].includes(b.status)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (b.status !== "quote") return NextResponse.json({ error: "This booking is already confirmed" }, { status: 409 });
  const claimed = await prisma.storageBooking.updateMany({ where: { id: b.id, acceptedAt: null, status: "quote" }, data: { acceptedAt: new Date(), acceptedBy: `${v.name} (${v.clientName})` } });
  if (!claimed.count) return NextResponse.json({ error: "You've already accepted this quote" }, { status: 409 });
  await tellStorageTeam(`${v.clientName} accepted storage quote ${b.number}: confirm it`, `Accepted by ${v.name}`, `/storage/bookings/${b.id}`);
  return NextResponse.json({ bookings: await clientStorage(v.clientId) });
}
