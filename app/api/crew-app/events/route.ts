// Events stage 3.2 (19 Dec 2026): the events this crew login is on that have a run sheet sent to phones.
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { myEvents } from "@/lib/eventPhones";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ events: await myEvents(u.crew.id, u.userId) });
}
