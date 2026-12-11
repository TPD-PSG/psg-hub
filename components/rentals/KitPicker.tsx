"use client";
// Adding kit to a hire or package (5 Dec 2026). Two ways in, side by side:
//  - Search: type part of a name ("cloud", "cable 10m", or "12 source 4" to set the quantity too),
//    arrow to a match, Enter adds it and the box is ready for the next one.
//  - Browse: every product grouped by category, each with a quantity and a + button.
// When the hire's dates are known it shows how many of each are still free once this hire's own
// lines are counted, and turns amber when an add would ask for more (still allowed: sub-hire the rest).
// On a sectioned (event) quote, the section chosen at the top is where everything added goes.
import { useId, useMemo, useRef, useState } from "react";
import { input, muted } from "@/lib/twsUi";
import type { Product, Pkg } from "./format";
import { splitQty, searchKit } from "@/lib/kitSearch";

const words = (s: string) => s.toLowerCase().split(/\s+/).filter(Boolean);
const hay = (p: Product) => [p.name, p.category, p.manufacturer, p.model].filter(Boolean).join(" ").toLowerCase();
const catName = (c: string | null) => (c ? c.charAt(0).toUpperCase() + c.slice(1) : "Other");

type Hit = { kind: "product"; p: Product } | { kind: "package"; k: Pkg };

export default function KitPicker({ products, packages, free, usedOf, onAdd, onAddPackage, sections, target, onTarget, compact, withAccessories, noBrowse }: {
  products: Product[]; packages?: Pkg[];
  /** What's free on the dates in play (null when there are no dates, or for a package). */
  free?: Map<number, number> | null;
  /** How many of a product this hire already uses on the same days. */
  usedOf: (productId: number) => number;
  onAdd: (productId: number, quantity: number) => void;
  onAddPackage?: (id: number) => void;
  /** Sections to add into, and which one is chosen. */
  sections?: string[]; target?: number; onTarget?: (i: number) => void;
  compact?: boolean;
  /** The kit list down the side does the browsing (11 Dec 2026): just the search box here. */
  noBrowse?: boolean;
  /** Adding a product adds its accessories too: say so beside it. */
  withAccessories?: boolean;
}) {
  const uid = useId();
  const [q, setQ] = useState("");
  const [qty, setQty] = useState("1");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const [browse, setBrowse] = useState(false);
  const [browseQty, setBrowseQty] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState("");
  const [note, setNote] = useState("");
  const box = useRef<HTMLInputElement>(null);
  const live = useMemo(() => products.filter(p => !p.archived), [products]);

  const { qty: typedQty, text } = splitQty(q);
  const hits: Hit[] = useMemo(() => {
    const w = words(text);
    if (!w.length) return [];
    const ps = searchKit(live, text).map(p => ({ kind: "product" as const, p }));
    const ks = (packages ?? []).filter(k => { const h = k.name.toLowerCase(); return w.every(x => h.includes(x)); }).slice(0, 3).map(k => ({ kind: "package" as const, k }));
    return [...ps, ...ks];
  }, [text, live, packages]);

  const left = (pid: number) => { const f = free?.get(pid); return f == null ? null : f - usedOf(pid); };
  const freeChip = (pid: number, adding: number) => {
    const l = left(pid);
    if (l == null) return null;
    const over = adding > l;
    return (
      <span className="text-xs font-bold px-1.5 py-0.5 whitespace-nowrap" style={over
        ? { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)", border: "1px solid var(--tws-warn-line)" }
        : { background: "var(--tws-tint)", color: "var(--tws-ink)" }}>
        {l <= 0 ? "None free" : `${l} free`}{over && l > 0 ? ` · ${adding - l} short` : ""}
      </span>
    );
  };
  const into = sections && target != null && sections[target] ? ` to ${sections[target] || `section ${target + 1}`}` : "";

  function pick(h: Hit | undefined) {
    if (!h) return;
    if (h.kind === "package") { onAddPackage?.(h.k.id); setNote(`Added the ${h.k.name} package${into}`); }
    else {
      const n = typedQty ?? Math.max(1, Math.min(10_000, parseInt(qty) || 1));
      onAdd(h.p.id, n);
      const l = left(h.p.id);
      const accs = withAccessories ? h.p.accessories?.length ?? 0 : 0;
      setNote(`Added ${n} × ${h.p.name}${accs ? ` and its ${accs} accessor${accs === 1 ? "y" : "ies"}` : ""}${into}${l != null && n > l ? ` · ${n - Math.max(0, l)} more than are free, sub-hire the rest` : ""}`);
    }
    setQ(""); setQty("1"); setActive(0); setOpen(false);
    box.current?.focus();
  }

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive(a => Math.min(hits.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(hits[active]); }
    else if (e.key === "Escape") { setOpen(false); }
  };

  const groups = useMemo(() => {
    const w = words(filter);
    const m = new Map<string, Product[]>();
    for (const p of live) {
      if (w.length && !w.every(x => hay(p).includes(x))) continue;
      const c = catName(p.category);
      m.set(c, [...(m.get(c) ?? []), p]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([c, ps]) => [c, ps.sort((a, b) => a.name.localeCompare(b.name))] as const);
  }, [live, filter]);

  const listId = `${uid}-list`;
  const showList = open && hits.length > 0;
  return (
    <div className="flex flex-col gap-2 p-3" style={{ background: "var(--tws-tint)", border: "1px solid var(--tws-line)" }} aria-label="Add kit">
      {sections && sections.length > 0 && onTarget && (
        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Add kit into section">
          <span className="text-xs font-semibold mr-1" style={muted}>Adding into</span>
          {sections.map((s, i) => (
            <button key={i} type="button" role="radio" aria-checked={target === i} onClick={() => onTarget(i)}
              className="text-xs font-bold px-2.5 py-1.5 min-h-[32px]"
              style={target === i ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" } : { background: "var(--tws-card)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" }}>
              {s || `Section ${i + 1}`}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2 items-start flex-wrap">
        <input aria-label="Quantity to add" style={{ ...input, width: 64 }} inputMode="numeric" value={typedQty != null ? String(typedQty) : qty}
          disabled={typedQty != null} onChange={e => setQty(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); box.current?.focus(); } }} />
        <div className="relative flex-1 min-w-[200px]">
          <input ref={box} role="combobox" aria-expanded={showList} aria-controls={listId} aria-autocomplete="list"
            aria-activedescendant={showList ? `${uid}-o${active}` : undefined} aria-label={`Search kit to add${into}`}
            style={input} placeholder={compact ? "Search kit…" : "Search kit: e.g. cloud, cable 10m, or 12 source 4"} value={q}
            onChange={e => { setQ(e.target.value); setActive(0); setOpen(true); }} onKeyDown={onKey}
            onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
          {showList && (
            <ul id={listId} role="listbox" aria-label="Matching kit" className="absolute left-0 right-0 z-20 mt-1 max-h-80 overflow-auto shadow-lg"
              style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)" }}>
              {hits.map((h, i) => (
                <li key={h.kind === "product" ? `p${h.p.id}` : `k${h.k.id}`} id={`${uid}-o${i}`} role="option" aria-selected={i === active}
                  onMouseDown={e => { e.preventDefault(); pick(h); }} onMouseEnter={() => setActive(i)}
                  className="flex items-center gap-2 px-3 py-2 cursor-pointer text-sm"
                  style={i === active ? { background: "var(--tws-tint-2)" } : undefined}>
                  {h.kind === "product" ? (<>
                    <span className="flex-1 min-w-0"><strong>{h.p.name}</strong>{h.p.category && <span style={muted}> · {catName(h.p.category)}</span>}
                      {withAccessories && !!h.p.accessories?.length && <span style={muted}> · with {h.p.accessories.length} accessor{h.p.accessories.length === 1 ? "y" : "ies"}</span>}</span>
                    {freeChip(h.p.id, typedQty ?? (parseInt(qty) || 1))}
                  </>) : (<>
                    <span className="flex-1 min-w-0"><strong>{h.k.name}</strong> <span style={muted}>· package of {h.k.items.length}</span></span>
                  </>)}
                </li>
              ))}
            </ul>
          )}
          {open && text && !hits.length && <p className="text-xs mt-1" style={muted}>Nothing matches “{text}”. Add it under Kit first, or sub-hire it.</p>}
        </div>
        {!noBrowse && <button type="button" onClick={() => setBrowse(b => !b)} aria-expanded={browse} className="text-sm font-semibold px-3 py-2 min-h-[36px]"
          style={{ background: "var(--tws-card)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" }}>{browse ? "Hide categories" : "Browse by category"}</button>}
      </div>
      <p className="text-xs" role="status" aria-live="polite" style={muted}>{note || "Type to search, use ↑ ↓ to choose, Enter to add. Start with a number to set how many."}</p>
      {browse && !noBrowse && (
        <div className="flex flex-col gap-2 pt-1">
          <input aria-label="Filter categories" style={{ ...input, maxWidth: 320 }} placeholder="Filter the list" value={filter} onChange={e => setFilter(e.target.value)} />
          <div className="flex flex-col gap-1 max-h-[28rem] overflow-auto pr-1">
            {groups.map(([c, ps]) => (
              <details key={c} open={!!filter || groups.length === 1} style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)" }}>
                <summary className="cursor-pointer px-3 py-2 text-sm font-bold">{c} <span className="font-normal" style={muted}>({ps.length})</span></summary>
                <ul className="flex flex-col">
                  {ps.map(p => {
                    const n = Math.max(1, Math.min(10_000, parseInt(browseQty[p.id] ?? "1") || 1));
                    return (
                      <li key={p.id} className="flex items-center gap-2 px-3 py-1.5 text-sm flex-wrap" style={{ borderTop: "1px solid var(--tws-line-soft)" }}>
                        <span className="flex-1 min-w-[140px]">{p.name}{p.manufacturer && <span style={muted}> · {p.manufacturer}</span>}</span>
                        {freeChip(p.id, n)}
                        <input aria-label={`How many ${p.name}`} style={{ ...input, width: 56, padding: "4px 6px" }} inputMode="numeric" value={browseQty[p.id] ?? "1"}
                          onChange={e => setBrowseQty({ ...browseQty, [p.id]: e.target.value.replace(/[^\d]/g, "").slice(0, 5) })} />
                        <button type="button" aria-label={`Add ${n} ${p.name}${into}`} className="text-sm font-bold px-3 min-h-[32px]"
                          style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" }}
                          onClick={() => { onAdd(p.id, n); setBrowseQty({ ...browseQty, [p.id]: "1" }); const l = left(p.id); setNote(`Added ${n} × ${p.name}${into}${l != null && n > l ? ` · ${n - Math.max(0, l)} more than are free, sub-hire the rest` : ""}`); }}>+ Add</button>
                      </li>
                    );
                  })}
                </ul>
              </details>
            ))}
            {!groups.length && <p className="text-sm" style={muted}>No kit matches that.</p>}
          </div>
          {packages && packages.length > 0 && onAddPackage && (
            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-xs font-semibold" style={muted}>Packages</span>
              {packages.map(k => (
                <button key={k.id} type="button" onClick={() => { onAddPackage(k.id); setNote(`Added the ${k.name} package${into}`); }}
                  className="text-xs font-bold px-2.5 py-1.5" style={{ background: "var(--tws-card)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" }}>+ {k.name}</button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
