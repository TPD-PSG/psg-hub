// Replacing TeamTrack, TWS stage part d (7 Dec 2026): the TWS freelancer invoices screen. PSG staff who
// can open the workshop see it; workshop managers approve (then Finance pays) or send back.
import { NextResponse } from "next/server";
import { staffInSpace } from "@/lib/spaceAccess";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { twsInvoices, actOnTwsInvoice } from "@/lib/twsInvoices";

export const dynamic = "force-dynamic";

async function open(slug: string) {
  const s = await staffInSpace(slug);
  if ("error" in s) return s;
  if (s.space.kind === "rentals") return { error: NextResponse.json({ error: "This is for workshop spaces" }, { status: 404 }) };
  return { ...s, manager: await isWorkshopManager(s.user.userId, s.user.role, s.space.id) };
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const o = await open((await params).slug);
  if ("error" in o) return o.error;
  return NextResponse.json({ space: o.space, canAct: o.manager, invoices: await twsInvoices(o.space.id) });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const o = await open((await params).slug);
  if ("error" in o) return o.error;
  if (!o.manager) return NextResponse.json({ error: "Only workshop managers approve or send back freelancer invoices" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id), action = b.action === "approve" || b.action === "send_back" ? b.action : null;
  if (!Number.isInteger(id) || !action) return NextResponse.json({ error: "Say which invoice and what to do" }, { status: 400 });
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 400) : null;
  const r = await actOnTwsInvoice(o.space.id, id, o.user.userId, action, note);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ canAct: true, invoices: await twsInvoices(o.space.id) });
}
