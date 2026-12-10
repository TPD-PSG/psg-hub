// Phone apps stage 7c (11 Dec 2026): which storage spaces are free for some dates, or from a date rolling on.
// Staff with Storage only, as on the website's Storage page.
import { NextResponse } from "next/server";
import { officeViewer } from "@/lib/staffOffice";
import { storageFree } from "@/lib/staffStorage";
import { parseDay } from "@/lib/rentalAccess";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const v = await officeViewer();
  if (!v) return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const q = new URL(req.url).searchParams;
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const from = parseDay(q.get("from")) ?? today;
  const to = q.get("to") ? parseDay(q.get("to")) : null;
  if (q.get("to") && !to) return NextResponse.json({ error: "That end date isn't a date" }, { status: 400 });
  if (to && to < from) return NextResponse.json({ error: "The end date is before the start" }, { status: 400 });
  const out = await storageFree(v, from, to);
  if (!out) return NextResponse.json({ error: "You don't have Storage in the Hub" }, { status: 403 });
  return NextResponse.json(out);
}
