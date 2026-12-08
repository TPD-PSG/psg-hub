import { NextRequest, NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

export async function PUT(req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { name: "The name can't be blank" });
  if (blank) return blank;
  const hotel = await prisma.hotel.update({
    where: { id: Number(id) },
    data: {
      name:    body.name,
      city:    body.city || null,
      address: body.address || null,
      postcode: typeof body.postcode === "string" && body.postcode.trim() ? body.postcode.trim().toUpperCase().slice(0, 12) : null,
      phone:   body.phone || null,
      email:   body.email || null,
      website: body.website || null,
      notes:   body.notes || null,
    },
  });
  return NextResponse.json(hotel);
}

export async function DELETE(_: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  await prisma.hotel.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
