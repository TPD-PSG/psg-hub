// Group H&S stage 7: one method statement. The show's team writes it; saving takes its sign-off (and the
// pack's) off, so it's signed as it stands.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resetPackSignoff } from "@/lib/hsShow";
import { msDetail, saveMs } from "@/lib/hsShowMs";
import { loadMs } from "../load";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadMs((await params).id);
  if (r instanceof NextResponse) return r;
  return NextResponse.json(await msDetail(r.ms.id, r.me.userId, r.me.role));
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadMs((await params).id);
  if (r instanceof NextResponse) return r;
  const res = await saveMs(r.ms, await req.json().catch(() => ({})));
  if ("error" in res) return NextResponse.json({ error: res.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadMs((await params).id);
  if (r instanceof NextResponse) return r;
  if (r.ms.counterAt) return NextResponse.json({ error: "It's countersigned: change it (which takes the sign-off off) before removing it" }, { status: 409 });
  await prisma.hsMethodStatement.delete({ where: { id: r.ms.id } });
  await resetPackSignoff(r.ms.packId);
  return NextResponse.json({ ok: true });
}
