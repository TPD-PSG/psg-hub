// Group H&S stage 7: one Construction Phase Plan. The show's team writes it; a change after it's signed
// takes the sign-off off and makes the next version.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cppDetail, saveCpp } from "@/lib/hsCpp";
import { loadCpp } from "../load";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadCpp((await params).id);
  if (r instanceof NextResponse) return r;
  return NextResponse.json(await cppDetail(r.cpp.id, r.me.userId, r.me.role));
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadCpp((await params).id);
  if (r instanceof NextResponse) return r;
  await saveCpp(r.cpp, await req.json().catch(() => ({})));
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadCpp((await params).id);
  if (r instanceof NextResponse) return r;
  if (r.cpp.counterAt) return NextResponse.json({ error: "It's countersigned: change it (which takes the sign-off off) before removing it" }, { status: 409 });
  await prisma.hsCpp.delete({ where: { id: r.cpp.id } });
  return NextResponse.json({ ok: true });
}
