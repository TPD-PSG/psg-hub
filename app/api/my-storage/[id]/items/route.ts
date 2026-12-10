// Storage, stage 4 (9 Dec 2026): a client asks for items out of storage on a day
// ({ itemIds, wantedOn, note }). The storage team is told, and loads them out from the booking.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientViewer } from "@/lib/clientPortal";
import { dayOf } from "@/lib/storageBookingCore";
import { tellStorageTeam } from "@/lib/storageBookingServer";
import { clientItems } from "@/lib/storageItemsServer";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await clientViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  const body = await req.json().catch(() => ({}));
  const b = Number.isInteger(id) ? await prisma.storageBooking.findFirst({ where: { id, clientId: v.clientId }, select: { id: true, number: true, status: true } }) : null;
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!["live", "ending"].includes(b.status)) return NextResponse.json({ error: "Items can be asked for once they're in storage" }, { status: 409 });
  const ids: number[] = Array.isArray(body.itemIds) ? [...new Set(body.itemIds.map(Number).filter(Number.isInteger))] as number[] : [];
  if (!ids.length) return NextResponse.json({ error: "Tick the items you want out" }, { status: 400 });
  const items = await prisma.storageItem.findMany({ where: { id: { in: ids }, bookingId: b.id, status: "in" }, select: { id: true, code: true, name: true } });
  if (items.length !== ids.length) return NextResponse.json({ error: "Some of those items aren't in storage on this booking" }, { status: 400 });
  const wanted = typeof body.wantedOn === "string" ? new Date(body.wantedOn) : null;
  if (!wanted || Number.isNaN(wanted.getTime())) return NextResponse.json({ error: "Pick the day you want them" }, { status: 400 });
  if (dayOf(wanted) < dayOf(new Date())) return NextResponse.json({ error: "Pick today or a day after" }, { status: 400 });
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;
  await prisma.storageItemRequest.create({ data: { bookingId: b.id, wantedOn: dayOf(wanted), note, requestedBy: `${v.name ?? "Client"} (${v.clientName})`, requestedById: v.userId, items: { create: items.map(i => ({ itemId: i.id })) } } });
  await tellStorageTeam(`Items wanted out: ${b.number}`, `${v.clientName} wants ${items.length} item${items.length === 1 ? "" : "s"} on ${dayOf(wanted).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}: ${items.slice(0, 5).map(i => i.name).join(", ")}${items.length > 5 ? "…" : ""}`, "/storage/requests");
  return NextResponse.json({ storage: await clientItems(v.clientId) }, { status: 201 });
}
