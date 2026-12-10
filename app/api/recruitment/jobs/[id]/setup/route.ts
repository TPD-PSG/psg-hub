// Recruitment stage 4 (10 Dec 2026): a job's hiring team, what happens at each stage, the practical
// task's brief and the scorecard headings.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { jobSetup, saveJobSetup } from "@/lib/recruitmentRecord";

type Ctx = { params: Promise<{ id: string }> };
const deny = (s: 401 | 403) => NextResponse.json({ error: s === 401 ? "Unauthorized" : "Forbidden" }, { status: s });

export async function GET(_req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return deny(me.status);
  const s = await jobSetup(me, Number((await params).id));
  return s ? NextResponse.json(s) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return deny(me.status);
  const r = await saveJobSetup(me, Number((await params).id), (await req.json().catch(() => ({}))) ?? {});
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
