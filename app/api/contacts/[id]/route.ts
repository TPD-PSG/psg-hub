import { NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // PSG staff only (13 Dec 2026, round 5 audit)
  const role = (session.user as { role?: string }).role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const data = await req.json().catch(() => ({}));
  const blank = blanked(data, { name: "The name can't be blank" });
  if (blank) return blank;
  const contact = await prisma.contact.update({
    where: { id: parseInt(id) },
    data: { name: data.name, role: data.role ?? null, email: data.email ?? null, phone: data.phone ?? null, notes: data.notes ?? null },
  });
  return NextResponse.json(contact);
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // PSG staff only (13 Dec 2026, round 5 audit)
  const role = (session.user as { role?: string }).role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  await prisma.contact.delete({ where: { id: parseInt(id) } });
  return NextResponse.json({ ok: true });
}
