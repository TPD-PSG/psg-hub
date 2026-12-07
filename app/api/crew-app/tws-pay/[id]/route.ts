// Replacing TeamTrack, TWS stage part d (7 Dec 2026): "Make invoice" to TWS from their confirmed days
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { makeTwsInvoice, myTwsPay } from "@/lib/twsPay";
import { readInvoiceAsk } from "@/lib/twsPayCore";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await crewAppUser();
  if ("error" in me) return me.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const a = readInvoiceAsk(await req.json().catch(() => null));
  if ("error" in a) return NextResponse.json({ error: a.error }, { status: 400 });
  const r = await makeTwsInvoice(me.crew.id, me.userId, id, a.data);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ made: r, bookings: await myTwsPay(me.crew.id) });
}
