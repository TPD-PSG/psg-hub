// Who an emailed invoice is from, in the Supplier Register (10 Dec 2026). Finance only.
// GET: { match } when it's clearly one register supplier (linked without asking); otherwise
// { proposal, near } — their details read off the invoice by AI to add them as a new supplier, and any
// register suppliers with a similar name. The read is kept for a while so reopening doesn't pay again.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { loadBase64 } from "@/lib/storage";
import { extractJson, pdfBlock, nullable, objectSchema } from "@/lib/claude";
import { SUPPLIER_CATEGORIES } from "@/lib/supplierName";
import { matchSupplier, nearSuppliers, tidyProposal, type SupplierProposal } from "@/lib/supplierFromInvoice";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const IMAGE = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
const read = new Map<number, { at: number; raw: Record<string, unknown> | null }>(); // invoice id → what the AI read

export async function GET(_: NextRequest, ctx: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  const inv = Number.isInteger(id) ? await prisma.emailedInvoice.findUnique({ where: { id }, select: { id: true, supplier: true, fromAddress: true, issueDate: true, dueDate: true, mime: true, file: true, fileKey: true, companyInvoice: { select: { supplierId: true, supplier: { select: { id: true, name: true } } } } } }) : null;
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.companyInvoice?.supplier) return NextResponse.json({ match: { ...inv.companyInvoice.supplier, why: "already filed" } });

  const list = await prisma.supplier.findMany({ select: { id: true, name: true, email: true, website: true }, orderBy: { name: "asc" } });
  const m = matchSupplier(inv, list);
  if (m) return NextResponse.json({ match: { id: m.supplier.id, name: m.supplier.name, why: m.why } });
  const near = nearSuppliers(inv.supplier ?? "", list).map(s => ({ id: s.id, name: s.name }));

  // Read their details off the invoice (cached for 6 hours; one small AI call)
  let hit = read.get(inv.id);
  if (!hit || Date.now() - hit.at > 6 * 3600e3) {
    let raw: Record<string, unknown> | null = null;
    const data = await loadBase64(inv.fileKey, inv.file || null);
    const isPdf = inv.mime === "application/pdf";
    if (data && (isPdf || (IMAGE as readonly string[]).includes(inv.mime))) {
      try {
        raw = await extractJson<Record<string, unknown>>({
          feature: "supplier-from-invoice",
          model: "claude-haiku-5-5",
          maxTokens: 1500,
          content: [
            isPdf ? pdfBlock(data) : { type: "image" as const, source: { type: "base64" as const, media_type: inv.mime as (typeof IMAGE)[number], data } },
            { type: "text", text: `This invoice was sent to us (Production Solutions Group). Read the details of the company or person who SENT it (the supplier), copied exactly as printed. Use null for anything not printed; never guess, and never give our own details.
- name: their trading or company name
- address: their postal address, one line, commas between parts
- email, phone, website: theirs (prefer an accounts email if one is given)
- contactName: a named person at the supplier, only if one is printed as their contact
- vatNumber: their VAT registration number; companyNumber: their company registration number
- accountName, sortCode, accountNumber, iban: the bank details they ask to be paid into
- category: which of these fits them best: ${SUPPLIER_CATEGORIES.join(", ")} (use "other" if none clearly fits)` },
          ],
          schema: objectSchema({
            name: nullable("string"), address: nullable("string"), email: nullable("string"), phone: nullable("string"), website: nullable("string"),
            contactName: nullable("string"), vatNumber: nullable("string"), companyNumber: nullable("string"),
            accountName: nullable("string"), sortCode: nullable("string"), accountNumber: nullable("string"), iban: nullable("string"), category: nullable("string"),
          }),
        });
      } catch (err) { console.error("Supplier details read failed:", err instanceof Error ? err.message : err); }
    }
    hit = { at: Date.now(), raw };
    if (raw) read.set(inv.id, hit);
  }
  const proposal: SupplierProposal = tidyProposal(hit.raw, inv);
  // What the invoice itself prints (their accounts email, their name in full) may find them after all
  const again = hit.raw ? matchSupplier({ supplier: proposal.name, fromAddress: proposal.email }, list) : null;
  if (again) return NextResponse.json({ match: { id: again.supplier.id, name: again.supplier.name, why: `${again.why} on the invoice` } });
  return NextResponse.json({ proposal, near, readOk: !!hit.raw });
}
