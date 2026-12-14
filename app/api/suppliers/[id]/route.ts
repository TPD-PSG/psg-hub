import { geoFields } from "@/lib/placeGeo"; // map positions worldwide, 14 Dec 2026
import { readMaterialTypes } from "@/lib/workshopMaterialsCore"; // 14 Dec 2026
import { NextRequest, NextResponse } from "next/server";
import { checkNominal } from "@/lib/nominalCodes";
import { blanked } from "@/lib/required";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { termsOf } from "@/lib/invoiceParties";
import { insuranceFields } from "@/lib/supplierInsurance";
import { canEditSuppliers } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { financePeople } from "@/lib/purchaseApproval";
import { companyNumberOf } from "@/lib/clients";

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
  const was = await prisma.supplier.findUnique({ where: { id: Number(id) }, select: { defaultNominal: true, twsDefaultNominal: true, email: true, phone: true, name: true, address: true } });
  const nominal = await checkNominal(body.defaultNominal, was?.defaultNominal);
  if ("error" in nominal) return NextResponse.json({ error: nominal.error }, { status: 400 });
  const twsNominal = await checkNominal(body.twsDefaultNominal, was?.twsDefaultNominal, "tws"); // TWS's own Sage (13 Dec 2026)
  if ("error" in twsNominal) return NextResponse.json({ error: twsNominal.error }, { status: 400 });
  const insurance = insuranceFields(body);
  if ("error" in insurance) return NextResponse.json({ error: insurance.error }, { status: 400 });
  const supplier = await prisma.supplier.update({
    where: { id: Number(id) },
    data: {
      ...geoFields(body, was ? { address: was.address } : null),
      name: body.name,
      category: body.category,
      contactName: body.contactName ?? null,
      email: body.email ?? null,
      phone: body.phone ?? null,
      website: body.website ?? null,
      address: body.address ?? null,
      // Workshop materials (14 Dec 2026): only changed when the form sends them
      materialTypes: body.materialTypes === undefined ? undefined : readMaterialTypes(body.materialTypes),
      deliveryNote: body.deliveryNote === undefined ? undefined : typeof body.deliveryNote === "string" && body.deliveryNote.trim() ? body.deliveryNote.trim().slice(0, 300) : null,
      companyNumber: companyNumberOf(body.companyNumber),
      notes: body.notes ?? null,
      paymentTermsDays: body.paymentTermsDays === undefined ? undefined : termsOf(body.paymentTermsDays) ?? null,
      defaultNominal: nominal.code, // Sage code their invoices start with (7 Dec 2026)
      twsDefaultNominal: twsNominal.code,
      ...insurance, // public liability (12 Dec 2026), for Stage Door
      preferred: body.preferred === undefined ? undefined : body.preferred === true, // 14 Dec 2026
    },
  });
  // Their email or phone changed (13 Dec 2026): Finance is told, as remittances go to that email and bank
  // checks ring that number
  const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
  const moved = [norm(was?.email) !== norm(supplier.email) ? `email ${was?.email || "none"} → ${supplier.email || "none"}` : null, norm(was?.phone) !== norm(supplier.phone) ? `phone ${was?.phone || "none"} → ${supplier.phone || "none"}` : null].filter(Boolean);
  if (was && moved.length) {
    const me = Number((session.user as { id?: string }).id);
    const by = (await prisma.user.findUnique({ where: { id: me }, select: { name: true } }))?.name ?? "Someone";
    await notify((await financePeople()).filter(x => x !== me), { title: `${by} changed ${supplier.name}'s contact details`, body: `${moved.join("; ")}. Remittances go to their email, and bank checks ring their number: if you didn't expect this, check it.`, link: "/suppliers", kind: "supplier_bank_changed" }).catch(() => {});
  }
  return NextResponse.json(supplier);
}

/** The ★ Preferred star (14 Dec 2026): { preferred: true | false }, without the whole form. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const who = session.user as { role?: string; permissions?: string | null };
  if (!canEditSuppliers(who.role, who.permissions)) return NextResponse.json({ error: "You need the Suppliers section to edit suppliers" }, { status: 403 });
  const id = Number((await params).id) || 0;
  const body = await req.json().catch(() => ({}));
  if (typeof body.preferred !== "boolean") return NextResponse.json({ error: "Say whether they're preferred" }, { status: 400 });
  if (!(await prisma.supplier.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await prisma.supplier.update({ where: { id }, data: { preferred: body.preferred } }));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as { role?: string }).role !== "admin") return NextResponse.json({ error: "Only admins can delete a supplier" }, { status: 403 });
  const { id } = await params;
  // The record of their bank details (13 Dec 2026) is kept for fraud checks, so a supplier that's had
  // bank details can't be deleted
  if (await prisma.supplierBankChange.count({ where: { supplierId: Number(id), what: { notIn: ["viewed", "exported"] } } }))
    return NextResponse.json({ error: "They've had bank details, and that record is kept, so they can't be deleted: rename them (e.g. \"Old: …\") instead" }, { status: 409 });
  await prisma.supplier.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
