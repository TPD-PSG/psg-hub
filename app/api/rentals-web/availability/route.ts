// Rentals website (stage 1, 11 Dec 2026): how many of each ticked item are free for a hire's dates,
// and its guide price for them. ?from=YYYY-MM-DD&to=YYYY-MM-DD[&items=slug,slug]. Public: no sign-in,
// nothing about hires or clients in it.
import { NextResponse } from "next/server";
import { parseDay } from "@/lib/rentalAccess";
import { webAvailability } from "@/lib/rentalsWeb";
import { MAX_WEB_DAYS, webHireDays } from "@/lib/rentalsWebCore";

export const dynamic = "force-dynamic";
const CORS = { "Access-Control-Allow-Origin": "*" };
const bad = (error: string) => NextResponse.json({ error }, { status: 400, headers: CORS });

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const from = parseDay(q.get("from")), to = parseDay(q.get("to"));
  if (!from || !to) return bad("Give the hire dates as from=YYYY-MM-DD&to=YYYY-MM-DD");
  if (to < from) return bad("The return date is before the start");
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  if (from < today) return bad("The hire can't start in the past");
  const days = webHireDays(from, to);
  if (days > MAX_WEB_DAYS) return bad(`Look at up to ${MAX_WEB_DAYS} days at a time; for longer hires, ask the office`);
  const slugs = q.get("items") ? q.get("items")!.split(",").map(s => s.trim()).filter(Boolean).slice(0, 200) : null;
  const items = await webAvailability(from, to, slugs, q.get("space"));
  return NextResponse.json({ from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), days, items }, { headers: { ...CORS, "Cache-Control": "public, max-age=60" } });
}
