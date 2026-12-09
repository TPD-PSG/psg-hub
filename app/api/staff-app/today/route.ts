// Phone apps stage 5 (9 Dec 2026): the top of Today for PMs and the office: what's waiting on you
// (times to confirm, crew answers, places to fill, things to approve, holiday, tasks) and today's crew.
import { NextResponse } from "next/server";
import { needs, staffViewer } from "@/lib/staffApp";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await staffViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  return NextResponse.json(await needs(v));
}
