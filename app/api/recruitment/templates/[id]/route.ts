// One advert template (build plan stage 1, 10 Dec 2026): change or delete it. Jobs keep their own
// copy of the advert, so deleting a template changes no job.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recMe, saveTemplate } from "@/lib/recruitment";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const r = await saveTemplate(me, Number((await params).id), (await req.json().catch(() => ({}))) ?? {});
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return NextResponse.json({ error: me.status === 401 ? "Unauthorized" : "Forbidden" }, { status: me.status });
  const id = Number((await params).id);
  const n = await prisma.recAdvertTemplate.deleteMany({ where: { id } });
  return n.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
