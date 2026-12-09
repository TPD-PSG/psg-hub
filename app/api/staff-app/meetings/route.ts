// Phone apps stage 7 (9 Dec 2026): my fixed meetings with the Teams or Zoom link, and polls waiting for my vote.
import { NextResponse } from "next/server";
import { officeViewer, myMeetings } from "@/lib/staffOffice";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await officeViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return NextResponse.json(await myMeetings(v));
}
