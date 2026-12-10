// Storage, stage 4 (9 Dec 2026): decline an item request ({ reason }); the client is told. (Doing one
// is loading out with its requestId, on the booking's moves.)
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { REQUEST_SELECT } from "@/lib/storageItemsServer";
import { tellClientUsers } from "@/lib/storageItemsMail";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  const body = await req.json().catch(() => ({}));
  if (body.action !== "decline") return NextResponse.json({ error: "Decline it, or load the items out from the booking" }, { status: 400 });
  const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;
  if (!reason) return NextResponse.json({ error: "Say why, so the client knows" }, { status: 400 });
  const r = Number.isInteger(id) ? await prisma.storageItemRequest.findUnique({ where: { id }, select: { id: true, status: true, booking: { select: { number: true, clientId: true } } } }) : null;
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const claimed = await prisma.storageItemRequest.updateMany({ where: { id, status: "open" }, data: { status: "declined", declineReason: reason } });
  if (!claimed.count) return NextResponse.json({ error: "That request isn't open any more" }, { status: 409 });
  if (r.booking.clientId) await tellClientUsers(r.booking.clientId, `Item request on ${r.booking.number} can't be done`, reason);
  return NextResponse.json({ request: await prisma.storageItemRequest.findUnique({ where: { id }, select: REQUEST_SELECT }) });
}
