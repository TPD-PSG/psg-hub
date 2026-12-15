// What a kit label's QR opens (10 Dec 2026): /k/<barcode> finds the unit and goes to its product in
// that rentals space's Kit page, which checks the person may see it. Signed-out people sign in first.
// An asset's number (Assets register) opens the asset instead.
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { cleanBarcode, validBarcode } from "@/lib/rentals";

export const metadata = { title: "Kit label" };

export default async function KitLabelLink({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  let code = "";
  try { code = cleanBarcode(decodeURIComponent(raw)); } catch { notFound(); }
  if (!validBarcode(code)) notFound();
  const unit = await prisma.rentalUnit.findFirst({ where: { barcode: code }, select: { productId: true, product: { select: { entity: { select: { slug: true, hasSpace: true, archived: true } } } } } });
  // Assets (15 Dec 2026) share the label: a company asset's number opens it in the register
  if (!unit && (await prisma.asset.findUnique({ where: { number: code }, select: { id: true } }))) redirect(`/assets/${encodeURIComponent(code)}`);
  const e = unit?.product.entity;
  if (!unit || !e?.slug || !e.hasSpace || e.archived) {
    return (
      <main className="px-4 sm:px-10 py-10 max-w-xl">
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800 }}>No kit with code {code}</h1>
        <p className="text-sm mt-3" style={{ color: "var(--psg-muted)" }}>This label&apos;s unit isn&apos;t in the Hub any more. Check the code on the label against Rentals › Kit.</p>
      </main>
    );
  }
  redirect(`/spaces/${e.slug}/kit?product=${unit.productId}&q=${encodeURIComponent(code)}`);
}
