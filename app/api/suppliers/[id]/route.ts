import { NextRequest, NextResponse } from "next/server";
import { blanked } from "@/lib/required";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { termsOf } from "@/lib/invoiceParties";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { name: "The name can't be blank" });
  if (blank) return blank;
  const supplier = await prisma.supplier.update({
    where: { id: Number(id) },
    data: {
      name: body.name,
      category: body.category,
      contactName: body.contactName ?? null,
      email: body.email ?? null,
      phone: body.phone ?? null,
      website: body.website ?? null,
      address: body.address ?? null,
      notes: body.notes ?? null,
      paymentTermsDays: body.paymentTermsDays === undefined ? undefined : termsOf(body.paymentTermsDays) ?? null,
    },
  });
  return NextResponse.json(supplier);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  await prisma.supplier.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
