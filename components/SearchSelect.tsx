"use client";

// A drop-down you can type into (15 Dec 2026, Toby: "instead of a drop down list, can we start typing
// and it picks it up", for long lists across the Hub: venues, suppliers, clients, shows, people, jobs).
// Type any part of the name or its hint (a town, a number) in any order; the matches list under the
// box, names starting with what's typed first; arrow keys + Enter or a click picks one. Short fixed
// lists (status, yes/no) stay as ordinary drop-downs.
import { useId, useMemo, useRef, useState } from "react";

const ADD = "__add" as const; // the "+ Add …" row

export type SearchOption = { value: string; label: string; hint?: string | null; group?: string | null };

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Options matching what's typed: every word must appear in the label, hint or group; labels starting with it first. */
export function matchOptions<T extends SearchOption>(options: T[], q: string, max = 50): T[] {
  const words = norm(q).split(" ").filter(w => w && w !== "the");
  if (!words.length) return options.slice(0, max);
  const scored: { o: T; s: number; i: number }[] = [];
  options.forEach((o, i) => {
    const name = norm(o.label), hay = `${name} ${norm(o.hint ?? "")} ${norm(o.group ?? "")}`;
    if (!words.every(w => hay.includes(w))) return;
    const bare = name.replace(/^the /, "");
    scored.push({ o, i, s: bare.startsWith(words[0]) ? 0 : name.split(" ").some(x => x.startsWith(words[0])) ? 1 : 2 });
  });
  return scored.sort((a, b) => a.s - b.s || a.i - b.i).slice(0, max).map(x => x.o);
}

export default function SearchSelect<T extends SearchOption>({ options, value, onChange, placeholder = "Type to search", disabled, className, style, listStyle, id, ariaLabel, noneLabel, required, name, onAdd, addLabel = "new" }: {
  options: T[]; value: string; onChange: (value: string, option: T | null) => void; placeholder?: string; disabled?: boolean;
  className?: string; style?: React.CSSProperties; listStyle?: React.CSSProperties; id?: string; ariaLabel?: string;
  /** A first choice that clears it (e.g. "None"); none when left out. */
  noneLabel?: string; required?: boolean; name?: string;
  /** Offers "+ Add “what's typed” as a new …" at the foot of the list (15 Dec 2026: add a client or venue from a quote). */
  onAdd?: (typed: string) => void; addLabel?: string;
}) {
  const picked = options.find(o => o.value === value) ?? null;
  const [q, setQ] = useState<string | null>(null); // null: not typing, the box shows what's picked
  const [hi, setHi] = useState(0);
  const listId = useId();
  const box = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => (q == null ? [] : matchOptions(options, q)), [options, q]);
  const typed = q?.trim() ?? "";
  const exact = hits.some(o => o.label.trim().toLowerCase() === typed.toLowerCase());
  const rows: (T | null | typeof ADD)[] = [...(q != null && noneLabel && picked && !typed ? [null] : []), ...hits, ...(onAdd && typed && !exact ? [ADD] : [])];
  const open = q != null && (q.trim() !== "" || options.length <= 60 || rows.length > 0);
  const show = (o: T) => `${o.label}${o.hint ? `, ${o.hint}` : ""}`;
  const startAdd = (t: string) => { setQ(null); setHi(0); (document.activeElement as HTMLElement | null)?.blur(); onAdd?.(t); };
  const choose = (o: T | null | typeof ADD) => {
    if (o === ADD) { startAdd(typed); return; }
    onChange(o ? o.value : "", o); setQ(null); setHi(0); (document.activeElement as HTMLElement | null)?.blur();
  };

  return (
    <div className="relative min-w-0">
      <input ref={box} id={id} aria-label={ariaLabel} className={className} style={style} disabled={disabled} autoComplete="off"
        role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        placeholder={picked ? show(picked) : (noneLabel && !value ? noneLabel : placeholder)}
        value={q ?? (picked ? show(picked) : "")}
        onFocus={() => { setQ(""); setHi(0); }}
        onBlur={() => setTimeout(() => setQ(null), 150)}
        onChange={e => { setQ(e.target.value); setHi(0); }}
        onKeyDown={e => {
          if (q == null) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setHi(h => Math.min(h + 1, Math.max(rows.length - 1, 0))); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); if (rows[hi] !== undefined) choose(rows[hi]); }
          else if (e.key === "Escape") { setQ(null); box.current?.blur(); }
        }} />
      {/* Keeps "required" working in forms: empty until something's picked */}
      {(required || name) && <input type="text" tabIndex={-1} aria-hidden name={name} required={required} value={value} onChange={() => {}} className="absolute opacity-0 pointer-events-none w-px h-px bottom-0 left-4" />}
      {open && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto m-0 list-none shadow-lg"
          style={{ border: "1px solid rgba(128,128,128,.45)", borderRadius: 4, ...(listStyle ?? style), padding: 0 }}>
          {rows.length === 0 ? <li className="px-3 py-2 text-sm opacity-70">Nothing matches “{q!.trim()}”</li>
            : rows.map((o, i) => o === ADD ? (
              <li key="__add" role="option" aria-selected={i === hi} onMouseDown={e => { e.preventDefault(); startAdd(typed); }} onMouseEnter={() => setHi(i)}
                className="px-3 py-2 text-sm cursor-pointer font-semibold" style={{ borderTop: "1px solid rgba(128,128,128,.35)", ...(i === hi ? { background: "rgba(128,128,160,.28)" } : {}) }}>
                + Add “{typed}” as a {addLabel}
              </li>
            ) : (
              <li key={o ? o.value : "__none"} role="option" aria-selected={i === hi} onMouseDown={e => { e.preventDefault(); choose(o); }} onMouseEnter={() => setHi(i)}
                className="px-3 py-2 text-sm cursor-pointer" style={i === hi ? { background: "rgba(128,128,160,.28)" } : undefined}>
                {o ? <><span className="font-semibold">{o.label}</span>{o.hint ? <span className="opacity-70">, {o.hint}</span> : null}{o.group ? <span className="opacity-60 text-xs"> · {o.group}</span> : null}</> : <em className="opacity-80">{noneLabel}</em>}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
