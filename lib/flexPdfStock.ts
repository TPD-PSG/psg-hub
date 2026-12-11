// Import rental kit from Flex's Inventory Count PDF (11 Dec 2026): reading the PDF's text, the plan
// against this rentals space's kit, and the import itself. The rules are in flexPdfStockCore.
import { prisma } from "@/lib/prisma";
import { nextBarcodes } from "@/lib/rentals";
import { readFlexPdf, planFlexImport, type PdfLine, type PlanRow } from "@/lib/flexPdfStockCore";
import { pdfLines } from "@/lib/flexPdfText";

/** Read the PDF and plan the import into this rentals space. */
export async function planFromPdf(entityId: number, buf: Uint8Array): Promise<{ rows: PlanRow[] } | { error: string }> {
  let lines: PdfLine[];
  try { lines = await pdfLines(buf); } catch { return { error: "That PDF couldn't be read. Is it Flex's Inventory Count report?" }; }
  const read = readFlexPdf(lines);
  if ("error" in read) return read;
  if (!read.products.length) return { error: "No kit found in that PDF" };
  const hub = await prisma.rentalProduct.findMany({ where: { entityId }, select: { id: true, name: true, category: true, folder: true, units: { select: { barcode: true } } } });
  const codes = read.products.flatMap(p => p.units.map(u => u.barcode));
  const mine = new Set(hub.flatMap(h => h.units.map(u => u.barcode)));
  const others = await prisma.rentalUnit.findMany({ where: { barcode: { in: codes.filter(c => !mine.has(c)) } }, select: { barcode: true, product: { select: { name: true, entity: { select: { name: true } } } } } });
  const elsewhere = new Map(others.map(o => [o.barcode, `${o.product.name} (${o.product.entity.name})`]));
  return { rows: planFlexImport(read.products, hub.map(h => ({ id: h.id, name: h.name, category: h.category, folder: h.folder, barcodes: h.units.map(u => u.barcode) })), elsewhere) };
}

/** Import the chosen rows. New products are made in their category and folder; a matched product
 *  takes Flex's category and folder; units are added with Flex's barcodes, then new Hub barcodes for
 *  the rest of Flex's count. Nothing else on a product (rates, notes) is changed. */
export async function importRows(entityId: number, prefixFrom: string, rows: PlanRow[]) {
  const prefix = (prefixFrom.match(/[A-Za-z0-9]/g) ?? []).join("").slice(0, 3) || "RC";
  const used = new Set((await prisma.rentalUnit.findMany({ where: { barcode: { startsWith: prefix.toUpperCase() } }, select: { barcode: true } })).map(u => u.barcode));
  const done = { added: 0, updated: 0, units: 0, newBarcodes: 0 };
  await prisma.$transaction(async tx => {
    for (const r of rows) {
      if (r.action === "skip" || r.action === "same") continue;
      const made = nextBarcodes(prefix, used, r.makeUnits);
      made.forEach(b => used.add(b));
      const units = [
        ...r.addUnits.map(u => ({ barcode: u.barcode, serial: u.serial, purchasedAt: u.purchasedAt ? new Date(`${u.purchasedAt}T12:00:00Z`) : null, purchaseCost: u.purchaseCost })),
        ...made.map(barcode => ({ barcode, purchaseCost: r.purchaseCost || null })),
      ];
      if (r.action === "new") {
        await tx.rentalProduct.create({ data: { entityId, name: r.name, category: r.category, folder: r.folder, replacementCost: r.replacementCost || null, units: { create: units } } });
        done.added++;
      } else if (r.productId) {
        await tx.rentalProduct.update({ where: { id: r.productId }, data: { category: r.category, folder: r.folder, units: { create: units } } });
        done.updated++;
      }
      done.units += units.length;
      done.newBarcodes += made.length;
    }
  }, { timeout: 60_000 });
  return done;
}
