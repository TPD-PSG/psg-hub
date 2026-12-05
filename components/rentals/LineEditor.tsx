"use client";
// Product lines with quantities, for packages and hires. Shows what's free when `free` is given.
import { input } from "@/lib/twsUi";
import { linePrice } from "@/lib/rentals";
import { gbp, type Product, type Pkg } from "./format";
import KitPicker from "./KitPicker";

export type EditLine = { productId: number; quantity: number; dayRate?: number | null; weekRate?: number | null; unitPrice?: number | null; discountPct?: number | null; note?: string | null };

/** pricing: the hire's charged days. Each line then shows its price for the hire, which can be
 *  replaced by our own price per unit, and a discount. */
/** needOf: how many of a product the whole hire wants on these days (an event quote's other
 *  sections count too); without it, just these lines. */
/** noPicker: the add box lives elsewhere (a sectioned quote has one picker at the top).
 *  moveTo / drag: on a sectioned quote, a line can be moved to another section from a menu, or dragged. */
export default function LineEditor({ products, packages, lines, onChange, free, label = "Kit", pricing, needOf, noPicker, moveTo, drag }: {
  products: Product[]; packages?: Pkg[]; lines: EditLine[]; onChange: (l: EditLine[]) => void;
  free?: Map<number, number> | null; label?: string; pricing?: { days: number } | null; needOf?: (productId: number) => number; idPrefix?: string;
  noPicker?: boolean;
  moveTo?: { options: { value: number; label: string }[]; onMove: (lineIndex: number, to: number) => void };
  drag?: { from: number };
}) {
  const prod = (id: number) => products.find(p => p.id === id);
  const numOrNull = (v: string) => (v.trim() === "" ? null : Math.max(0, Number(v) || 0));
  const name = (id: number) => products.find(p => p.id === id)?.name ?? "Product";
  const need = new Map<number, number>();
  for (const l of lines) need.set(l.productId, (need.get(l.productId) ?? 0) + l.quantity);
  const add = (productId: number, quantity = 1) => {
    const i = lines.findIndex(l => l.productId === productId);
    onChange(i >= 0 ? lines.map((l, j) => (j === i ? { ...l, quantity: l.quantity + quantity } : l)) : [...lines, { productId, quantity }]);
  };
  const addPackage = (id: number) => {
    const p = packages?.find(x => x.id === id);
    if (!p) return;
    let next = [...lines];
    for (const it of p.items) {
      const i = next.findIndex(l => l.productId === it.productId);
      next = i >= 0 ? next.map((l, j) => (j === i ? { ...l, quantity: l.quantity + it.quantity } : l)) : [...next, { productId: it.productId, quantity: it.quantity }];
    }
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold">{label}</span>
      {lines.length === 0 && <p className="text-sm" style={{ color: "var(--tws-muted)" }}>Nothing added yet.</p>}
      {lines.map((l, i) => {
        const f = free?.get(l.productId);
        const short = f != null && (needOf ? needOf(l.productId) : need.get(l.productId) ?? 0) > f;
        return (
          <div key={`${l.productId}-${i}`} className="flex items-center gap-2 flex-wrap" draggable={!!drag}
            onDragStart={drag ? e => { e.dataTransfer.setData("application/x-kit-line", JSON.stringify({ from: drag.from, index: i })); e.dataTransfer.effectAllowed = "move"; } : undefined}
            style={drag ? { cursor: "grab" } : undefined} title={drag ? "Drag to another section" : undefined}>
            {drag && <span aria-hidden="true" className="text-xs select-none" style={{ color: "var(--tws-muted)" }}>⋮⋮</span>}
            <input aria-label={`Quantity of ${name(l.productId)}`} style={{ ...input, width: 70 }} inputMode="numeric" value={l.quantity}
              onChange={e => { const n = parseInt(e.target.value) || 0; onChange(lines.map((x, j) => (j === i ? { ...x, quantity: Math.max(0, Math.min(10_000, n)) } : x))); }} />
            <span className="flex-1 min-w-[140px] text-sm font-semibold">{name(l.productId)}</span>
            {pricing && (() => {
              const rates = { quantity: l.quantity, dayRate: l.dayRate !== undefined ? l.dayRate : prod(l.productId)?.dayRate ?? null, weekRate: l.weekRate !== undefined ? l.weekRate : prod(l.productId)?.weekRate ?? null };
              const listEach = linePrice(rates, pricing.days).each;
              const p = linePrice({ ...rates, unitPrice: l.unitPrice, discountPct: l.discountPct }, pricing.days);
              const set = (k: "unitPrice" | "discountPct", v: string) => onChange(lines.map((x, j) => (j === i ? { ...x, [k]: k === "discountPct" && v.trim() !== "" ? Math.min(100, Math.max(0, Number(v) || 0)) : numOrNull(v) } : x)));
              return (<>
                <label className="flex items-center gap-1 text-xs" style={{ color: "var(--tws-muted)" }}>£ each
                  <input aria-label={`Price each for ${name(l.productId)}`} style={{ ...input, width: 84, padding: "5px 6px" }} inputMode="decimal" placeholder={listEach.toFixed(2)}
                    value={l.unitPrice ?? ""} onChange={e => set("unitPrice", e.target.value)} /></label>
                <label className="flex items-center gap-1 text-xs" style={{ color: "var(--tws-muted)" }}>% off
                  <input aria-label={`Discount on ${name(l.productId)}`} style={{ ...input, width: 52, padding: "5px 6px" }} inputMode="decimal" placeholder="0"
                    value={l.discountPct ?? ""} onChange={e => set("discountPct", e.target.value)} /></label>
                <span className="text-sm font-bold w-20 text-right">{gbp(p.amount)}</span>
              </>);
            })()}
            {f != null && <span className="text-xs font-bold px-2 py-1" style={short ? { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)", border: "1px solid var(--tws-warn-line)" } : { background: "var(--tws-tint)", color: "var(--tws-ink)" }}>
              {short ? `Short: ${Math.max(0, f)} free` : `${f} free`}</span>}
            {moveTo && moveTo.options.length > 0 && (
              <select aria-label={`Move ${name(l.productId)} to another section`} style={{ ...input, width: "auto", padding: "4px 6px", fontSize: 12 }} value=""
                onChange={e => e.target.value !== "" && moveTo.onMove(i, Number(e.target.value))}>
                <option value="">Move to…</option>
                {moveTo.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )}
            <button type="button" aria-label={`Remove ${name(l.productId)}`} onClick={() => onChange(lines.filter((_, j) => j !== i))} className="text-xs font-semibold px-1" style={{ color: "var(--tws-bad-ink)" }}>Remove</button>
          </div>
        );
      })}
      {!noPicker && <KitPicker products={products} packages={packages} free={free} usedOf={pid => (needOf ? needOf(pid) : need.get(pid) ?? 0)} onAdd={add} onAddPackage={packages?.length ? addPackage : undefined} compact={!pricing} />}
    </div>
  );
}
