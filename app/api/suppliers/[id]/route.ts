import { NextRequest, NextResponse } from "next/server";
import { checkNominal } from "@/lib/nominalCodes";
import { blanked } from "@/lib/required";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { termsOf } from "@/lib/invoiceParties";
import { canEditSuppliers } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const who = session.user as { role?: string; permissions?: string | null };
  if (!canEditSuppliers(who.role, who.permissions)) return NextResponse.json({ error: "You need the Suppliers section to edit suppliers" }, { status: 403 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { name: "The name can't be blank" });
  if (blank) return blank;
  const nominal = await checkNominal(body.defaultNominal, (await prisma.supplier.findUnique({ where: { id: Number(id) }, select: { defaultNominal: true } }))?.defaultNominal);
  if ("error" in nominal) return NextResponse.json({ error: nominal.error }, { status: 400 });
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
      defaultNominal: nominal.code, // Sage code their invoices start with (7 Dec 2026)
    },
  });
  return NextResponse.json(supplier);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Only admins can delete a supplier" }, { status: 403 });
  const { id } = await params;
  await prisma.supplier.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
