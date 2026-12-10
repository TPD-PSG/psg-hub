// Recruitment stage 6 (10 Dec 2026): job boards (feed addresses, LinkedIn company ids) and the keeping rules. POST: admins only.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { boardSettings, runRetention, saveBoardSettings } from "@/lib/recruitmentPool";

export async function GET() {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  return NextResponse.json(await boardSettings(me));
}

export async function POST(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const b = (await req.json().catch(() => ({}))) ?? {};
  // { action: "run" }: admins delete what's due now (the same as the hourly job)
  if (b.action === "run") {
    if (me.role !== "admin") return NextResponse.json({ error: "Only admins do this" }, { status: 403 });
    return NextResponse.json(await runRetention());
  }
  const r = await saveBoardSettings(me, b);
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
