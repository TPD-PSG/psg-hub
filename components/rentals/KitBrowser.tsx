"use client";
// The kit list down the side of a quote (11 Dec 2026), like Flex's Inventory panel: every product in
// folders (category, then the folders set on the Kit page), with a search box. Drag a product or
// package onto a section to add it there, or press + (or double-click) to add it to the section
// chosen at the top. Shows how many are free on the dates in play, amber when the hire wants more.
import { useMemo, useState } from "react";
import { input, muted } from "@/lib/twsUi";
import { kitTree, type Folder } from "@/lib/kitFolders";
import { searchKit } from "@/lib/kitSearch";
import type { Product, Pkg } from "./format";

/** What a dragged kit row carries. Drop targets read these with readKitDrop. */
export const KIT_PRODUCT = "application/x-kit-product";
export const KIT_PACKAGE = "application/x-kit-package";
export const isKitDrag = (e: React.DragEvent) => e.dataTransfer.types.includes(KIT_PRODUCT) || e.dataTransfer.types.includes(KIT_PACKAGE);
export function readKitDrop(e: React.DragEvent): { productId: number } | { packageId: number } | null {
  const p = Number(e.dataTransfer.getData(KIT_PRODUCT)), k = Number(e.dataTransfer.getData(KIT_PACKAGE));
  return Number.isInteger(p) && p > 0 ? { productId: p } : Number.isInteger(k) && k > 0 ? { packageId: k } : null;
}

export default function KitBrowser({ products, packages, free, usedOf, onAdd, onAddPackage, into }: {
  products: Product[]; packages?: Pkg[];
  free?: Map<number, number> | null;
  usedOf: (productId: number) => number;
  onAdd: (productId: number, quantity: number) => void;
  onAddPackage?: (id: number) => void;
  /** Where + adds to, e.g. "Main stage" (a sectioned quote). */
  into?: string;
}) {
  const [q, setQ] = useState("");
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const live = useMemo(() => products.filter(p => !p.archived), [products]);
  const text = q.trim();
  const shown = useMemo(() => (text ? searchKit(live, text, 500) : live), [live, text]);
  const tree = useMemo(() => kitTree(shown), [shown]);
  const pkgs = useMemo(() => (packages ?? []).filter(k => !text || k.name.toLowerCase().includes(text.toLowerCase())), [packages, text]);
  const isOpen = (k: string) => !!text || openKeys.has(k);
  const toggle = (k: string) => setOpenKeys(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const where = into ? ` into ${into}` : "";

  const add = (p: Product) => {
    onAdd(p.id, 1);
    const f = free?.get(p.id), over = f != null ? usedOf(p.id) + 1 - f : 0;
    setNote(`Added 1 × ${p.name}${where}${over > 0 ? ` · ${over} more than are free, sub-hire the rest` : ""}`);
  };
  const chip = (p: Product) => {
    const f = free?.get(p.id);
    if (f == null) return null;
    const left = f - usedOf(p.id);
    return <span className="text-[11px] font-bold px-1.5 py-0.5 shrink-0" title={`${Math.max(0, left)} still free on these dates`}
      style={left <= 0 ? { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)", border: "1px solid var(--tws-warn-line)" } : { background: "var(--tws-tint)", color: "var(--tws-ink)" }}>{Math.max(0, left)} left</span>;
  };

  const row = (p: Product, depth: number) => (
    <li key={p.id} draggable onDragStart={e => { setNote(""); e.dataTransfer.setData(KIT_PRODUCT, String(p.id)); e.dataTransfer.setData("text/plain", p.name); e.dataTransfer.effectAllowed = "copy"; }}
      onDoubleClick={() => add(p)} className="group flex items-center gap-1.5 py-1 pr-1 text-sm cursor-grab select-none"
      style={{ paddingLeft: 10 + depth * 14 }} title={into ? "Drag onto a section, or double-click to add" : "Drag onto the kit, or double-click to add"}>
      <span className="flex-1 min-w-0 truncate">{p.name}{p.manufacturer && <span style={muted}> · {p.manufacturer}</span>}</span>
      {chip(p)}
      <button type="button" aria-label={`Add 1 ${p.name}${where}`} onClick={() => add(p)} className="text-sm font-bold w-7 h-7 shrink-0"
        style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" }}>+</button>
    </li>
  );
  const folder = (f: Folder<Product>): React.ReactNode => {
    const open = isOpen(f.key);
    return (
      <li key={f.key}>
        <button type="button" aria-expanded={open} onClick={() => toggle(f.key)} className="w-full flex items-center gap-1.5 py-1.5 pr-1 text-sm text-left"
          style={{ paddingLeft: 4 + f.depth * 14, fontWeight: f.depth === 0 ? 700 : 600 }}>
          <span aria-hidden="true" className="w-3 text-xs" style={muted}>{open ? "▾" : "▸"}</span>
          <span aria-hidden="true">📁</span>
          <span className="flex-1 min-w-0 truncate">{f.name}</span>
          <span className="text-xs font-normal" style={muted}>{f.count}</span>
        </button>
        {open && (
          <ul>
            {f.folders.map(folder)}
            {f.items.map(p => row(p, f.depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <aside aria-label="Kit list" className="flex flex-col gap-2 p-2 min-w-0" style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)" }}>
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-sm font-bold">Kit</span>
        {openKeys.size > 0 && !text && <button type="button" className="text-xs font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setOpenKeys(new Set())}>Close all</button>}
      </div>
      <input type="search" aria-label="Search the kit list" style={input} placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} />
      <p className="text-xs px-1" role="status" aria-live="polite" style={muted}>{note || (into ? `Drag onto a section, or press + to add${where}.` : "Drag onto the kit, or press + to add.")}</p>
      <ul className="flex flex-col overflow-auto" style={{ maxHeight: "calc(100vh - 12rem)" }}>
        {pkgs.length > 0 && onAddPackage && (
          <li>
            <button type="button" aria-expanded={isOpen("#packages")} onClick={() => toggle("#packages")} className="w-full flex items-center gap-1.5 py-1.5 pr-1 text-sm font-bold text-left" style={{ paddingLeft: 4 }}>
              <span aria-hidden="true" className="w-3 text-xs" style={muted}>{isOpen("#packages") ? "▾" : "▸"}</span><span aria-hidden="true">📦</span>
              <span className="flex-1">Packages</span><span className="text-xs font-normal" style={muted}>{pkgs.length}</span>
            </button>
            {isOpen("#packages") && (
              <ul>
                {pkgs.map(k => (
                  <li key={k.id} draggable onDragStart={e => { setNote(""); e.dataTransfer.setData(KIT_PACKAGE, String(k.id)); e.dataTransfer.setData("text/plain", k.name); e.dataTransfer.effectAllowed = "copy"; }}
                    onDoubleClick={() => { onAddPackage(k.id); setNote(`Added the ${k.name} package${where}`); }}
                    className="flex items-center gap-1.5 py-1 pr-1 text-sm cursor-grab select-none" style={{ paddingLeft: 24 }} title={into ? "Drag onto a section, or double-click to add" : "Drag onto the kit, or double-click to add"}>
                    <span className="flex-1 min-w-0 truncate">{k.name} <span style={muted}>· {k.items.length} item{k.items.length === 1 ? "" : "s"}</span></span>
                    <button type="button" aria-label={`Add the ${k.name} package${where}`} onClick={() => { onAddPackage(k.id); setNote(`Added the ${k.name} package${where}`); }}
                      className="text-sm font-bold w-7 h-7 shrink-0" style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" }}>+</button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )}
        {tree.map(folder)}
        {!tree.length && <li className="text-sm px-1 py-2" style={muted}>{text ? `Nothing matches “${text}”.` : "No kit yet. Add it on the Kit page."}</li>}
      </ul>
    </aside>
  );
}
