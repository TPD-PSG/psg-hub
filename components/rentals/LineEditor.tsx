"use client";
// Product lines with quantities, for packages and hires. Shows what's free when `free` is given.
import { input } from "@/lib/twsUi";
import { linePrice, chargeText } from "@/lib/rentals";
import { gbp, type Product, type Pkg } from "./format";
import KitPicker from "./KitPicker";
import KitBrowser, { isKitDrag, readKitDrop } from "./KitBrowser";
import { useState } from "react";
import { addWithAccessories, setMainQuantity, removeLine, displayOrder, type AccessoriesOf } from "@/lib/rentalAccessories";

export type EditLine = { productId: number; quantity: number; dayRate?: number | null; weekRate?: number | null; unitPrice?: number | null; discountPct?: number | null; note?: string | null; accessoryOf?: number | null; rateBasis?: string | null };

/** pricing: the hire's charged days and weeks and whether it charges by the week or the day. Each
 *  line then shows its rate × weeks (or days) as Flex does, can switch week/day on its own, and its
 *  price for the hire can be replaced by our own price per unit, with a discount. */
/** needOf: how many of a product the whole hire wants on these days (an event quote's other
 *  sections count too); without it, just these lines. */
/** noPicker: the add box lives elsewhere (a sectioned quote has one picker at the top).
 *  moveTo / drag: on a sectioned quote, a line can be moved to another section from a menu, or dragged.
 *  accessories: on a hire, adding a product adds its accessories under it (free, so many per unit). */
export default function LineEditor({ products, packages, lines, onChange, free, label = "Kit", pricing, needOf, noPicker, moveTo, drag, accessories }: {
  products: Product[]; packages?: Pkg[]; lines: EditLine[]; onChange: (l: EditLine[]) => void;
  free?: Map<number, number> | null; label?: string; pricing?: { days: number; weeks?: number; basis?: string | null } | null; needOf?: (productId: number) => number; idPrefix?: string;
  noPicker?: boolean;
  moveTo?: { options: { value: number; label: string }[]; onMove: (lineIndex: number, to: number) => void };
  drag?: { from: number };
  accessories?: boolean;
}) {
  const prod = (id: number) => products.find(p => p.id === id);
  const numOrNull = (v: string) => (v.trim() === "" ? null : Math.max(0, Number(v) || 0));
  const name = (id: number) => products.find(p => p.id === id)?.name ?? "Product";
  const need = new Map<number, number>();
  for (const l of lines) need.set(l.productId, (need.get(l.productId) ?? 0) + l.quantity);
  const accOf: AccessoriesOf = pid => (accessories ? prod(pid)?.accessories ?? [] : []);
  const add = (productId: number, quantity = 1) => onChange(addWithAccessories(lines, productId, quantity, accOf));
  const addPackage = (id: number) => {
    const p = packages?.find(x => x.id === id);
    if (!p) return;
    let next = [...lines];
    for (const it of p.items) next = addWithAccessories(next, it.productId, it.quantity, accOf);
    onChange(next);
  };
  // With its own picker, the kit list sits down the side and kit can be dragged onto the lines (11 Dec 2026)
  const side = !noPicker;
  const usedOf = (pid: number) => (needOf ? needOf(pid) : need.get(pid) ?? 0);
  const [over, setOver] = useState(false);
  const drop = side ? {
    onDragOver: (e: React.DragEvent) => { if (isKitDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true); } },
    onDragLeave: (e: React.DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(false); },
    onDrop: (e: React.DragEvent) => {
      setOver(false);
      const k = readKitDrop(e);
      if (!k) return;
      e.preventDefault();
      if ("productId" in k) add(k.productId, 1); else addPackage(k.packageId);
    },
  } : {};
  const list = (
    <div className="flex flex-col gap-2 min-w-0 p-1" {...drop} style={over ? { outline: "2px dashed var(--tws-accent)", outlineOffset: 2 } : undefined}>
      <span className="text-sm font-semibold">{label}</span>
      {lines.length === 0 && <p className="text-sm" style={{ color: "var(--tws-muted)" }}>Nothing added yet.{side ? " Drag kit here from the list, or press +." : ""}</p>}
      {displayOrder(lines).map(({ line: l, index: i, under }) => {
        const f = free?.get(l.productId);
        const short = f != null && (needOf ? needOf(l.productId) : need.get(l.productId) ?? 0) > f;
        const acc = l.accessoryOf != null;
        const mainName = acc ? name(l.accessoryOf!) : "";
        return (
          <div key={`${l.productId}-${i}`} className="flex items-center gap-2 flex-wrap" draggable={!!drag && !acc}
            data-accessory={acc ? "true" : undefined}
            onDragStart={drag && !acc ? e => { e.dataTransfer.setData("application/x-kit-line", JSON.stringify({ from: drag.from, index: i })); e.dataTransfer.effectAllowed = "move"; } : undefined}
            style={{ ...(drag && !acc ? { cursor: "grab" } : {}), ...(under ? { marginLeft: 28, paddingLeft: 10, borderLeft: "2px solid var(--tws-line)" } : {}) }}
            title={drag && !acc ? "Drag to another section" : undefined}>
            {drag && !acc && <span aria-hidden="true" className="text-xs select-none" style={{ color: "var(--tws-muted)" }}>⋮⋮</span>}
            <input aria-label={`Quantity of ${name(l.productId)}${acc ? ` (with ${mainName})` : ""}`} style={{ ...input, width: acc ? 60 : 70 }} inputMode="numeric" value={l.quantity}
              onChange={e => { const n = Math.max(0, Math.min(10_000, parseInt(e.target.value) || 0)); onChange(setMainQuantity(lines, i, n, accOf)); }} />
            <span className={`flex-1 min-w-[140px] text-sm ${acc ? "" : "font-semibold"}`}>{name(l.productId)}
              {acc && <span className="text-xs" style={{ color: "var(--tws-muted)" }}> · accessory{under ? "" : ` of ${mainName}`}, included</span>}</span>
            {pricing && !acc && (() => {
              const rates = { quantity: l.quantity, dayRate: l.dayRate !== undefined ? l.dayRate : prod(l.productId)?.dayRate ?? null, weekRate: l.weekRate !== undefined ? l.weekRate : prod(l.productId)?.weekRate ?? null };
              const opts = { basis: pricing.basis, weeks: pricing.weeks };
              const list = linePrice({ ...rates, rateBasis: l.rateBasis }, pricing.days, opts);
              const p = linePrice({ ...rates, rateBasis: l.rateBasis, unitPrice: l.unitPrice, discountPct: l.discountPct }, pricing.days, opts);
              const set = (k: "unitPrice" | "discountPct", v: string) => onChange(lines.map((x, j) => (j === i ? { ...x, [k]: k === "discountPct" && v.trim() !== "" ? Math.min(100, Math.max(0, Number(v) || 0)) : numOrNull(v) } : x)));
              const hireBasis = pricing.basis ?? "";
              const setBasis = (v: string) => onChange(lines.map((x, j) => (j === i ? { ...x, rateBasis: v === hireBasis ? null : v || null } : x)));
              return (<>
                <span className="w-full flex flex-wrap items-center gap-2">
                  <span className="text-xs" style={{ color: "var(--tws-muted)", ...(l.unitPrice != null ? { textDecoration: "line-through" } : {}) }} title={l.unitPrice != null ? "Replaced by your price each" : undefined}>
                    {chargeText(list.charge, gbp, pricing.days)} · {gbp(list.each)} each</span>
                  <select aria-label={`Charge ${name(l.productId)} by`} style={{ ...input, width: "auto", padding: "4px 6px", fontSize: 12 }} value={l.rateBasis ?? hireBasis} onChange={e => setBasis(e.target.value)}>
                    {hireBasis === "" && <option value="">Wk+day</option>}
                    <option value="week">Week</option><option value="day">Day</option>
                  </select>
                </span>
                <label className="flex items-center gap-1 text-xs" style={{ color: "var(--tws-muted)" }}>£ each
                  <input aria-label={`Price each for ${name(l.productId)}`} style={{ ...input, width: 84, padding: "5px 6px" }} inputMode="decimal" placeholder={list.each.toFixed(2)}
                    value={l.unitPrice ?? ""} onChange={e => set("unitPrice", e.target.value)} /></label>
                <label className="flex items-center gap-1 text-xs" style={{ color: "var(--tws-muted)" }}>% off
                  <input aria-label={`Discount on ${name(l.productId)}`} style={{ ...input, width: 52, padding: "5px 6px" }} inputMode="decimal" placeholder="0"
                    value={l.discountPct ?? ""} onChange={e => set("discountPct", e.target.value)} /></label>
                <span className="text-sm font-bold w-20 text-right">{gbp(p.amount)}</span>
              </>);
            })()}
            {f != null && <span className="text-xs font-bold px-2 py-1" style={short ? { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)", border: "1px solid var(--tws-warn-line)" } : { background: "var(--tws-tint)", color: "var(--tws-ink)" }}>
              {short ? `Short: ${Math.max(0, f)} free` : `${f} free`}</span>}
            {moveTo && moveTo.options.length > 0 && !acc && (
              <select aria-label={`Move ${name(l.productId)} to another section`} style={{ ...input, width: "auto", padding: "4px 6px", fontSize: 12 }} value=""
                onChange={e => e.target.value !== "" && moveTo.onMove(i, Number(e.target.value))}>
                <option value="">Move to…</option>
                {moveTo.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )}
            <button type="button" aria-label={`Remove ${name(l.productId)}`} onClick={() => onChange(removeLine(lines, i))} className="text-xs font-semibold px-1" style={{ color: "var(--tws-bad-ink)" }}>Remove</button>
          </div>
        );
      })}
      {side && <KitPicker products={products} packages={packages} free={free} usedOf={usedOf} onAdd={add} onAddPackage={packages?.length ? addPackage : undefined} compact={!pricing} withAccessories={accessories} noBrowse />}
    </div>
  );
  if (!side) return list;
  return (
    <div className="grid gap-4 items-start lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-2 min-w-0">
        <KitBrowser products={products} packages={packages} free={free} usedOf={usedOf} onAdd={add} onAddPackage={packages?.length ? addPackage : undefined} />
      </div>
      {list}
    </div>
  );
}
