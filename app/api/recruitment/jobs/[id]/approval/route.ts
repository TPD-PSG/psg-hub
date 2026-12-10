// A director's approval before a job is posted (build plan stage 1, 10 Dec 2026). action: ask |
// approve (postAs published, internal or draft) | send_back (note needed) | withdraw. Only the
// company's named approvers decide (admins while none are named).
import { NextResponse } from "next/server";
import { jobApproval, recMe } from "@/lib/recruitment";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const b = (await req.json().catch(() => ({}))) ?? {};
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null;
  const r = await jobApproval(me, Number((await params).id), String(b.action ?? ""), note, typeof b.postAs === "string" ? b.postAs : null);
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
