// Recruitment jobs (build plan stage 1, 10 Dec 2026): the list (?company=, ?show=all for closed ones
// too), what the job form needs (?form=1) and writing a new job (a draft until approved).
import { NextResponse } from "next/server";
import { createJob, jobFormData, listJobs, recMe } from "@/lib/recruitment";
import { isRecCode } from "@/lib/recruitmentCore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const p = new URL(req.url).searchParams;
  if (p.get("form")) return NextResponse.json(await jobFormData(me));
  const raw = p.get("company");
  return NextResponse.json(await listJobs(me, isRecCode(raw) ? raw : null, p.get("show") === "all" ? "all" : "current"));
}

export async function POST(req: Request) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const body = await req.json().catch(() => ({}));
  const r = await createJob(me, body ?? {});
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
