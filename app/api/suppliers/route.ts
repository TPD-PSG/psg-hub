import { geoFields } from "@/lib/placeGeo"; // map positions worldwide, 14 Dec 2026
import { readMaterialTypes } from "@/lib/workshopMaterialsCore"; // 14 Dec 2026
import { NextRequest, NextResponse } from "next/server";
import { checkNominal } from "@/lib/nominalCodes";
import { missing } from "@/lib/required";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { termsOf } from "@/lib/invoiceParties";
import { insuranceFields } from "@/lib/supplierInsurance";
import { canEditSuppliers } from "@/lib/permissions";
import { companyNumberOf } from "@/lib/clients";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const suppliers = await prisma.supplier.findMany({ orderBy: [{ preferred: "desc" }, { name: "asc" }] }); // preferred first (14 Dec 2026)
  return NextResponse.json(suppliers);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const who = session.user as { role?: string; permissions?: string | null };
  if (!canEditSuppliers(who.role, who.permissions)) return NextResponse.json({ error: "You need the Suppliers section to add suppliers" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { name: "Add the supplier's name" });
  if (bad) return bad;
  const nominal = await checkNominal(body.defaultNominal);
  if ("error" in nominal) return NextResponse.json({ error: nominal.error }, { status: 400 });
  const twsNominal = await checkNominal(body.twsDefaultNominal, undefined, "tws"); // TWS's own Sage (13 Dec 2026)
  if ("error" in twsNominal) return NextResponse.json({ error: twsNominal.error }, { status: 400 });
  const insurance = insuranceFields(body);
  if ("error" in insurance) return NextResponse.json({ error: insurance.error }, { status: 400 });
  const supplier = await prisma.supplier.create({
    data: {
      ...geoFields(body),
      name: body.name,
      category: body.category ?? "other",
      contactName: body.contactName ?? null,
      email: body.email ?? null,
      phone: body.phone ?? null,
      website: body.website ?? null,
      address: body.address ?? null,
      materialTypes: readMaterialTypes(body.materialTypes), // workshop materials (14 Dec 2026)
      deliveryNote: typeof body.deliveryNote === "string" && body.deliveryNote.trim() ? body.deliveryNote.trim().slice(0, 300) : null,
      companyNumber: companyNumberOf(body.companyNumber),
      notes: body.notes ?? null,
      paymentTermsDays: body.paymentTermsDays === undefined ? undefined : termsOf(body.paymentTermsDays) ?? null,
      defaultNominal: nominal.code, // Sage code their invoices start with (7 Dec 2026)
      twsDefaultNominal: twsNominal.code,
      preferred: body.preferred === true, // 14 Dec 2026
      ...insurance, // public liability (12 Dec 2026), for Stage Door
    },
  });
  return NextResponse.json(supplier);
}
