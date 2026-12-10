// One recruitment job (build plan stage 1, 10 Dec 2026): read, change (details, who can see it, open
// or closed) and delete a job that was never approved.
import { NextResponse } from "next/server";
import { deleteJob, getJob, recMe, updateJob } from "@/lib/recruitment";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function who() {
  const me = await recMe();
  return "status" in me ? { res: NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status }) } : { me };
}

export async function GET(_req: Request, { params }: Ctx) {
  const w = await who(); if ("res" in w) return w.res;
  const j = await getJob(w.me, Number((await params).id));
  return j ? NextResponse.json(j) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: Ctx) {
  const w = await who(); if ("res" in w) return w.res;
  const r = await updateJob(w.me, Number((await params).id), (await req.json().catch(() => ({}))) ?? {});
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const w = await who(); if ("res" in w) return w.res;
  const r = await deleteJob(w.me, Number((await params).id));
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
