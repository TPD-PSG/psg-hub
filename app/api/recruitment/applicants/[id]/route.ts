// Recruitment stage 4 (10 Dec 2026): one applicant's record (GET), and their phone, address or
// experience (PUT). Hub staff who can see the job's company. DELETE (14 Dec): an admin deletes them now.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { getApplicant, updateApplicant } from "@/lib/recruitmentRecord";
import { deleteApplicantNow } from "@/lib/recruitmentPool";

type Ctx = { params: Promise<{ id: string }> };
const deny = (s: 401 | 403) => NextResponse.json({ error: s === 401 ? "Unauthorized" : "Forbidden" }, { status: s });

export async function GET(_req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return deny(me.status);
  const a = await getApplicant(me, Number((await params).id));
  return a ? NextResponse.json(a) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return deny(me.status);
  const r = await updateApplicant(me, Number((await params).id), (await req.json().catch(() => ({}))) ?? {});
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return deny(me.status);
  const r = await deleteApplicantNow(me, Number((await params).id));
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
