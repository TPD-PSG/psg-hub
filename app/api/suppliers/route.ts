import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { termsOf } from "@/lib/invoiceParties";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const suppliers = await prisma.supplier.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json(suppliers);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { name: "Add the supplier's name" });
  if (bad) return bad;
  const supplier = await prisma.supplier.create({
    data: {
      name: body.name,
      category: body.category ?? "other",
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
