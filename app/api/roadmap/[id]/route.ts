import { NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { ROADMAP_INCLUDE, roadmapTooLong } from "@/lib/roadmap";

export const dynamic = "force-dynamic";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const userId = Number((session.user as { id?: string }).id);
  const role = (session.user as { role?: string }).role;
  const existing = await prisma.roadmapItem.findUnique({ where: { id: Number(id) } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (existing.createdByUserId !== userId && role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const tooLong = roadmapTooLong(body);
  if (tooLong) return NextResponse.json({ error: tooLong }, { status: 400 });
  const blank = blanked(body, { title: "The title can't be blank" });
  if (blank) return blank;
  const item = await prisma.roadmapItem.update({
    where: { id: Number(id) },
    data: {
      title: body.title !== undefined ? body.title : undefined,
      body: body.body !== undefined ? body.body : undefined,
      category: body.category !== undefined ? body.category : undefined,
      status: body.status !== undefined ? body.status : undefined,
      pinned: body.pinned !== undefined ? body.pinned : undefined,
    },
    include: ROADMAP_INCLUDE,
  });
  return NextResponse.json(item);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const userId = Number((session.user as { id?: string }).id);
  const role = (session.user as { role?: string }).role;
  const item = await prisma.roadmapItem.findUnique({ where: { id: Number(id) } });
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (item.createdByUserId !== userId && role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  await prisma.roadmapItem.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
