// Events stage 3.2 (19 Dec 2026): one event on a crew phone: the run sheets as sent, radio channels, site
// contacts and their own shift. Saved on the phone for no signal.
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { eventForPhone } from "@/lib/eventPhones";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const e = await eventForPhone(u.crew.id, u.userId, Number((await params).id));
  if (!e) return NextResponse.json({ error: "This event isn't on your phone" }, { status: 404 });
  return NextResponse.json(e);
}
