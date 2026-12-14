import { NextRequest, NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { touchVenue } from "@/lib/night-run-sync";
import { isStaffRole } from "@/lib/spaceStaffPage";

export async function PUT(req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { name: "The name can't be blank" });
  if (blank) return blank;
  const contact = await prisma.venueContact.update({
    where: { id: Number(id) },
    data: {
      name: body.name ?? undefined,
      role: body.role ?? undefined,
      phone: body.phone ?? undefined,
      email: body.email ?? undefined,
      notes: body.notes ?? undefined,
      // Saving it counts as confirming it (14 Dec 2026)
      confirmedAt: new Date(), confirmedByName: session.user?.name ?? session.user?.email ?? null,
    },
  });
  await touchVenue(contact.venueId);
  return NextResponse.json(contact);
}

/** "Still right" (14 Dec 2026): PSG staff confirm a contact without changing it. */
export async function PATCH(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isStaffRole((session.user as { role?: string }).role)) return NextResponse.json({ error: "Only PSG staff can confirm venue contacts" }, { status: 403 });
  const { id } = await params;
  const found = await prisma.venueContact.findUnique({ where: { id: Number(id) || 0 }, select: { id: true } });
  if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const contact = await prisma.venueContact.update({ where: { id: found.id }, data: { confirmedAt: new Date(), confirmedByName: session.user?.name ?? session.user?.email ?? null } });
  return NextResponse.json(contact);
}

export async function DELETE(_req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const removed = await prisma.venueContact.delete({ where: { id: Number(id) } });
  await touchVenue(removed.venueId);
  return NextResponse.json({ ok: true });
}
