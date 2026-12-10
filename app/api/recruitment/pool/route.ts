// Recruitment stage 6 (10 Dec 2026): the talent pool. GET ?q=&company=; POST { action: "add", id, jobId } | { action: "ask", id }.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { addToJob, askToStay, talentPool } from "@/lib/recruitmentPool";

export async function GET(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const u = new URL(req.url);
  return NextResponse.json(await talentPool(me, u.searchParams.get("q"), u.searchParams.get("company")));
}

export async function POST(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const b = (await req.json().catch(() => ({}))) ?? {};
  const r = b.action === "add" ? await addToJob(me, Number(b.id), Number(b.jobId)) : b.action === "ask" ? await askToStay(me, Number(b.id)) : { error: "Unknown action", status: 400 };
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
