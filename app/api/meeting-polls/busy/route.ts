// Meeting polls (stage 4): who's busy when, for the new-poll grid. PSG staff only, Hub people only.
// GET ?users=1,2,3&from=<ISO>&to=<ISO>[&except=<pollId>] (up to 45 days).
import { NextResponse } from "next/server";
import { askViewer } from "@/lib/askData";
import { busyFor } from "@/lib/meetingPolls";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const v = await askViewer();
  if (!v) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (v.role !== "admin" && v.role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const q = new URL(req.url).searchParams;
  const users = (q.get("users") ?? "").split(",").map(Number).filter(n => Number.isInteger(n) && n > 0);
  const from = new Date(q.get("from") ?? ""), to = new Date(q.get("to") ?? "");
  if (isNaN(from.getTime()) || isNaN(to.getTime()) || to <= from) return NextResponse.json({ error: "Give a from and to" }, { status: 400 });
  if (to.getTime() - from.getTime() > 45 * 86_400_000) return NextResponse.json({ error: "Up to 45 days at a time" }, { status: 400 });
  const except = Number(q.get("except")) || undefined;
  return NextResponse.json({ busy: await busyFor(users, from, to, except, v) });
}
