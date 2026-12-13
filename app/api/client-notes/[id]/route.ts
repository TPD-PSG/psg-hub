// One client note (13 Dec 2026): deleted by the person who added it, or an admin.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientStaff } from "@/lib/clientAccess";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  const n = await prisma.clientNote.findUnique({ where: { id: Number((await params).id) || 0 } });
  if (!n) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (n.userId !== a.userId && a.role !== "admin") return NextResponse.json({ error: "Only the person who added it (or an admin) can delete it" }, { status: 403 });
  await prisma.clientNote.delete({ where: { id: n.id } });
  return NextResponse.json({ ok: true });
}
