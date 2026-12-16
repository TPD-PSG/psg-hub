// A Sage nominal code picker (7 Dec 2026), for expenses, invoices and suppliers. The list loads once per page.
// One list per Sage company (13 Dec 2026): pass book="tws" for TWS's own Sage list, else PSG's.
"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { isPostable, nominalLabel, type Book, type Nominal } from "@/lib/nominalCore";

type Loaded = { codes: Nominal[]; categories: Record<string, string> };
const cache: Partial<Record<Book, Promise<Loaded>>> = {};
/** A company's nominal list and each expense category's default code (shared by every picker on the page). */
export function loadNominals(fresh = false, book: Book = "psg"): Promise<Loaded> {
  if (!cache[book] || fresh) cache[book] = fetch(`/api/finance/nominal-codes?book=${book}`).then(r => (r.ok ? r.json() : { codes: [], categories: {} })).catch(() => ({ codes: [], categories: {} }));
  return cache[book]!;
}
export function useNominals(book: Book = "psg"): Loaded | null {
  const [d, setD] = useState<{ book: Book; data: Loaded } | null>(null);
  useEffect(() => { let live = true; void loadNominals(false, book).then(x => { if (live) setD({ book, data: x }); }); return () => { live = false; }; }, [book]);
  return d?.book === book ? d.data : null;
}

/** Whose Sage list a show's expenses use: its company's (TWS has its own). PSG's until known. */
export function useBookOfProduction(productionId: number | null | undefined): Book {
  const [b, setB] = useState<{ id: number; book: Book } | null>(null);
  useEffect(() => {
    if (!productionId) return;
    let live = true;
    void fetch(`/api/finance/nominal-codes?productionId=${productionId}`).then(r => (r.ok ? r.json() : null)).then(d => { if (live && d?.book) setB({ id: productionId, book: d.book === "tws" ? "tws" : "psg" }); }).catch(() => {});
    return () => { live = false; };
  }, [productionId]);
  return productionId && b?.id === productionId ? b.book : "psg";
}

type Props = {
  value: string | null | undefined;
  onChange: (code: string | null) => void;
  /** What a blank choice means, e.g. "Category default (7400 Travelling)". */
  blankLabel?: string;
  /** Income codes (4000s) for sales, cost codes for everything else; both when not set. */
  side?: "income" | "cost";
  /** Whose Sage list: PSG's (default) or TWS's. */
  book?: Book;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  disabled?: boolean;
};

export default function NominalSelect({ value, onChange, blankLabel = "None", side, book = "psg", className, style, ariaLabel = "Nominal code", disabled }: Props) {
  const d = useNominals(book);
  const all = d?.codes ?? [];
  const codes = all.filter(n => isPostable(n.code) && (!side || (side === "income" ? n.code < "5000" : n.code >= "5000")));
  // Every other code (e.g. a deposits code below 4000) is found by typing, not in the list (16 Dec 2026, Toby)
  const others = all.filter(n => !codes.includes(n));
  // A code that's been hidden (or isn't on the list) still shows when something's already coded to it
  const missing = value && !codes.some(n => n.code === value);
  return (
    <select aria-label={ariaLabel} className={className} style={style} disabled={disabled} value={value ?? ""} onChange={e => onChange(e.target.value || null)}>
      <option value="">{blankLabel}</option>
      {missing && <option value={value!}>{nominalLabel(value, d?.codes ?? [])}</option>}
      {codes.map(n => <option key={n.code} value={n.code}>{n.code} {n.name}</option>)}
      {others.length > 0 && (
        <optgroup label="Other codes" data-search-only="">
          {others.map(n => <option key={n.code} value={n.code}>{n.code} {n.name}</option>)}
        </optgroup>
      )}
    </select>
  );
}
