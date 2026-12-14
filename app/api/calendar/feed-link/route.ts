// Your calendar feed link (14 Dec 2026): GET says if it's on, POST makes a new one, DELETE turns it off.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { feedIsOn, newFeedLink, turnFeedOff } from "@/lib/calendarFeed";

async function me() {
  const id = Number((await auth())?.user?.id);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export async function GET() {
  const id = await me();
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ on: await feedIsOn(id) });
}

export async function POST() {
  const id = await me();
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ on: true, url: await newFeedLink(id) }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE() {
  const id = await me();
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await turnFeedOff(id);
  return NextResponse.json({ on: false });
}
