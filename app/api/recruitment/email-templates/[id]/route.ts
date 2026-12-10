// Recruitment stage 3 (10 Dec 2026): change or remove an applicant email template (admins).
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { deleteEmailTemplate, saveEmailTemplate } from "@/lib/recruitmentBoard";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const r = await saveEmailTemplate(me, Number((await params).id), (await req.json().catch(() => ({}))) ?? {});
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const r = await deleteEmailTemplate(me, Number((await params).id));
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
