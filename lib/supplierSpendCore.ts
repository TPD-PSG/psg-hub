// What we've spent with each supplier (10 Dec 2026), worked out from plain rows so tests can load it.
// Purchase invoices and POs count against a supplier when they're linked to it, or failing that when
// their supplier name matches its name (Ltd/Limited, & and "and" treated the same).
import { nameKey } from "./supplierName.ts";

export type SpendInvoice = { supplierId: number | null; party: string; netAmount: number; kind: string };
export type SpendPO = { supplierId: number | null; supplierName: string | null; status: string; total: number };
export type SupplierSpend = { invoices: number; spent: number; pos: number; poValue: number };

export function supplierSpend(suppliers: { id: number; name: string }[], invoices: SpendInvoice[], pos: SpendPO[]): Record<number, SupplierSpend> {
  const byKey = new Map<string, number>();
  for (const s of suppliers) { const k = nameKey(s.name); if (k.length >= 3 && !byKey.has(k)) byKey.set(k, s.id); }
  const known = new Set(suppliers.map(s => s.id));
  const who = (id: number | null, name: string | null) => (id != null && known.has(id) ? id : name ? byKey.get(nameKey(name)) ?? null : null);
  const out: Record<number, SupplierSpend> = {};
  const row = (id: number) => (out[id] ??= { invoices: 0, spent: 0, pos: 0, poValue: 0 });
  for (const i of invoices) {
    const id = who(i.supplierId, i.party);
    if (id == null) continue;
    const r = row(id);
    if (i.kind === "credit") r.spent -= Math.abs(i.netAmount);
    else { r.invoices++; r.spent += i.netAmount; }
  }
  for (const p of pos) {
    if (p.status === "cancelled" || p.status === "draft") continue;
    const id = who(p.supplierId, p.supplierName);
    if (id == null) continue;
    const r = row(id);
    r.pos++; r.poValue += p.total;
  }
  for (const r of Object.values(out)) { r.spent = Math.round(r.spent * 100) / 100; r.poValue = Math.round(r.poValue * 100) / 100; }
  return out;
}
