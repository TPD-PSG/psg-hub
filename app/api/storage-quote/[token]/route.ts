// Storage, stage 2 (9 Dec 2026): the client's quote link. Public: the long random token is the key.
// GET shows the quote; POST accepts it (name needed). Accepting doesn't confirm: the team does that.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { quoteView, tellStorageTeam } from "@/lib/storageBookingServer";

export const dynamic = "force-dynamic";
const ok = (t: string) => /^[A-Za-z0-9_-]{20,64}$/.test(t);

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const q = ok(token) ? await quoteView({ quoteToken: token }) : null;
  if (!q || ["pencil", "cancelled"].includes(q.status)) return NextResponse.json({ error: "This quote link isn't valid any more. Ask us for an up-to-date one." }, { status: 404 });
  return NextResponse.json({ quote: q });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  if (!ok(token)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { name?: unknown; agree?: unknown };
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  if (!name) return NextResponse.json({ error: "Type your name to accept" }, { status: 400 });
  if (body.agree !== true) return NextResponse.json({ error: "Tick that you agree to the storage terms" }, { status: 400 });
  const b = await prisma.storageBooking.findUnique({ where: { quoteToken: token }, select: { id: true, number: true, status: true, acceptedAt: true, client: { select: { name: true } }, contactName: true } });
  if (!b || ["pencil", "cancelled"].includes(b.status)) return NextResponse.json({ error: "This quote link isn't valid any more" }, { status: 404 });
  if (b.status !== "quote") return NextResponse.json({ error: "This booking is already confirmed" }, { status: 409 });
  // Only the first acceptance counts, so the team is told once
  const claimed = await prisma.storageBooking.updateMany({ where: { id: b.id, acceptedAt: null, status: "quote" }, data: { acceptedAt: new Date(), acceptedBy: `${name} (by the quote link)` } });
  if (!claimed.count) return NextResponse.json({ error: "This quote has already been accepted" }, { status: 409 });
  await tellStorageTeam(`${b.client?.name ?? b.contactName ?? "A client"} accepted storage quote ${b.number}: confirm it`, `Accepted by ${name}`, `/storage/bookings/${b.id}`);
  return NextResponse.json({ quote: await quoteView({ quoteToken: token }) });
}
