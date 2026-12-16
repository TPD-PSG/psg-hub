"use client";

// Type to find in any long drop-down, across the whole Hub (15 Dec 2026, Toby: "can we have this option
// in place of drop downs across the platform"). Any ordinary drop-down with more than LONG choices opens
// a search box instead of the long list: type any part of a name in any order, the matches list under it,
// click one or use the arrow keys and Enter. Short lists (status, yes/no) open as normal. The page's own
// drop-down stays where it is and still holds the value, so every form works as before: picking sets it
// and tells the page, the same as choosing from the list would. A drop-down marked data-native opts out.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { matchOptions, type SearchOption } from "@/components/SearchSelect";

const LONG = 12;
type Opt = SearchOption & { index: number; searchOnly?: boolean };
type Open = { sel: HTMLSelectElement; opts: Opt[]; q: string; rect: DOMRect; bg: string; fg: string };

function readOptions(sel: HTMLSelectElement): Opt[] {
  const out: Opt[] = [];
  Array.from(sel.options).forEach((o, index) => {
    if (o.disabled || o.hidden) return;
    const group = o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : null;
    // an option (or its group) marked data-search-only shows only once something's typed (16 Dec 2026)
    const searchOnly = o.hasAttribute("data-search-only") || !!o.parentElement?.hasAttribute("data-search-only");
    out.push({ value: o.value, label: o.text.trim() || "(blank)", hint: null, group, index, searchOnly });
  });
  return out;
}
const isLong = (el: EventTarget | null): el is HTMLSelectElement =>
  el instanceof HTMLSelectElement && !el.multiple && !el.disabled && el.size <= 1 && !el.closest("[data-native]") && readOptions(el).filter(o => o.value !== "").length > LONG;

/** A solid colour behind the drop-down, so the search panel reads in light (TWS) and dark (PSG) pages alike. */
function colours(el: HTMLElement) {
  const fg = getComputedStyle(el).color;
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const bg = getComputedStyle(n).backgroundColor;
    const a = bg.match(/rgba?\(([^)]+)\)/)?.[1].split(",").map(s => s.trim());
    if (a && (a.length < 4 || Number(a[3]) > 0.9)) return { bg, fg };
  }
  return { bg: "#0b1140", fg };
}

/** Set the page's drop-down the way choosing from it would, so its form sees the change. */
function pick(sel: HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, value);
  sel.dispatchEvent(new Event("input", { bubbles: true }));
  sel.dispatchEvent(new Event("change", { bubbles: true }));
}

export default function SelectSearch() {
  const [open, setOpen] = useState<Open | null>(null);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const start = (sel: HTMLSelectElement, q = "") => {
      const { bg, fg } = colours(sel);
      setOpen({ sel, opts: readOptions(sel), q, rect: sel.getBoundingClientRect(), bg, fg });
      setHi(0);
    };
    const coarse = () => window.matchMedia?.("(pointer: coarse)").matches;
    const down = (e: MouseEvent) => {
      if (panel.current?.contains(e.target as Node)) return;
      if (isLong(e.target) && e.button === 0) { e.preventDefault(); (e.target as HTMLSelectElement).focus(); start(e.target as HTMLSelectElement); return; }
      setOpen(null);
    };
    // Phones: their own picker would open on focus, so the search opens instead
    const focus = (e: FocusEvent) => { if (coarse() && isLong(e.target)) { (e.target as HTMLSelectElement).blur(); start(e.target as HTMLSelectElement); } };
    const key = (e: KeyboardEvent) => {
      if (!isLong(e.target) || e.ctrlKey || e.metaKey) return;
      const typed = e.key.length === 1 && e.key !== " " ? e.key : null;
      if (typed || e.key === " " || e.key === "Enter" || (e.altKey && e.key === "ArrowDown")) { e.preventDefault(); start(e.target as HTMLSelectElement, typed ?? ""); }
    };
    const move = () => setOpen(o => (o && o.sel.isConnected ? { ...o, rect: o.sel.getBoundingClientRect() } : null));
    document.addEventListener("mousedown", down, true);
    document.addEventListener("focusin", focus, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("scroll", move, true);
    window.addEventListener("resize", move);
    return () => {
      document.removeEventListener("mousedown", down, true);
      document.removeEventListener("focusin", focus, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", move, true);
      window.removeEventListener("resize", move);
    };
  }, []);

  useEffect(() => { if (open) box.current?.focus(); }, [open?.sel]); // eslint-disable-line react-hooks/exhaustive-deps -- focus once per drop-down opened

  const hits = useMemo(() => (open ? matchOptions(open.q.trim() ? open.opts : open.opts.filter(o => !o.searchOnly || o.value === open.sel.value), open.q, 200) : []), [open]);
  if (!open) return null;
  const close = (back = true) => { const s = open.sel; setOpen(null); if (back && !window.matchMedia?.("(pointer: coarse)").matches) s.focus(); };
  const choose = (o: Opt) => { pick(open.sel, o.value); close(); };
  const current = open.sel.value;
  const r = open.rect, vw = window.innerWidth, vh = window.innerHeight;
  const width = Math.min(Math.max(r.width, 280), vw - 16), left = Math.min(Math.max(8, r.left), vw - width - 8);
  const below = vh - r.bottom, up = below < 260 && r.top > below;
  const maxH = Math.max(160, Math.min(360, (up ? r.top : below) - 16));

  return createPortal(
    <div ref={panel} role="dialog" aria-label="Search the list" className="fixed z-[1000] flex flex-col shadow-2xl"
      style={{ left, width, ...(up ? { bottom: vh - r.top + 4 } : { top: r.bottom + 4 }), maxHeight: maxH, background: open.bg, color: open.fg, border: "1px solid rgba(128,128,128,.5)", borderRadius: 6, overflow: "hidden" }}>
      <input ref={box} value={open.q} placeholder="Type to search…" autoComplete="off" aria-label="Type to search the list"
        aria-controls="select-search-list" aria-activedescendant={hits[hi] ? `ss-${hits[hi].index}` : undefined} role="combobox" aria-expanded
        onChange={e => { setOpen({ ...open, q: e.target.value }); setHi(0); }}
        onKeyDown={e => {
          if (e.key === "ArrowDown") { e.preventDefault(); setHi(h => Math.min(h + 1, hits.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); if (hits[hi]) choose(hits[hi]); }
          else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); close(); }
        }}
        className="w-full px-3 py-2 text-sm outline-none" style={{ background: "transparent", color: "inherit", borderBottom: "1px solid rgba(128,128,128,.4)", fontSize: 16 }} />
      <ul id="select-search-list" role="listbox" className="overflow-y-auto m-0 p-0 list-none">
        {hits.length === 0 ? <li className="px-3 py-2 text-sm opacity-70">Nothing matches “{open.q.trim()}”</li>
          : hits.map((o, i) => (
            <li key={o.index} id={`ss-${o.index}`} role="option" aria-selected={o.value === current}
              ref={i === hi ? el => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onMouseDown={e => { e.preventDefault(); choose(o); }} onMouseEnter={() => setHi(i)}
              className="px-3 py-2 text-sm cursor-pointer flex justify-between gap-3"
              style={{ background: i === hi ? "rgba(128,128,160,.3)" : undefined, fontWeight: o.value === current ? 700 : 400 }}>
              <span className="min-w-0">{o.label}</span>{o.group && <span className="shrink-0 opacity-60 text-xs self-center">{o.group}</span>}
            </li>
          ))}
      </ul>
    </div>,
    document.body,
  );
}
