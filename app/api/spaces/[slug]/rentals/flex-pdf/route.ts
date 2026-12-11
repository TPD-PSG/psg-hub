// Import rental kit from Flex's Inventory Count PDF (11 Dec 2026). Send the PDF on its own to see
// what would happen; send it again with `keys` (the products picked) to import them. The PDF is read
// again on import, so the plan is always against the kit as it is now.
import { NextResponse } from "next/server";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { planFromPdf, importRows } from "@/lib/flexPdfStock";

const MAX = 20 * 1024 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return bad("Choose Flex's Inventory Count PDF");
  if (file.size > MAX) return bad("That file is over 20 MB");
  const buf = new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(...buf.slice(0, 5)) !== "%PDF-") return bad("That isn't a PDF");
  const plan = await planFromPdf(s.space.id, buf);
  if ("error" in plan) return bad(plan.error);

  const rawKeys = form?.get("keys");
  if (rawKeys == null) return NextResponse.json({ rows: plan.rows });
  let keys: unknown;
  try { keys = JSON.parse(String(rawKeys)); } catch { return bad("Pick the products to import"); }
  if (!Array.isArray(keys) || !keys.every(k => Number.isInteger(k))) return bad("Pick the products to import");
  const picked = new Set(keys as number[]);
  const rows = plan.rows.filter(r => picked.has(r.key));
  if (!rows.length) return bad("Tick at least one product to import");
  const done = await importRows(s.space.id, s.space.shortName ?? s.space.name, rows);
  return NextResponse.json(done);
}
