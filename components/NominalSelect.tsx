// A Sage nominal code picker (7 Dec 2026), for expenses, invoices and suppliers. The list loads once per page.
"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { isPostable, nominalLabel, type Nominal } from "@/lib/nominalCore";

type Loaded = { codes: Nominal[]; categories: Record<string, string> };
let cache: Promise<Loaded> | null = null;
/** The nominal list and each expense category's default code (shared by every picker on the page). */
export function loadNominals(fresh = false): Promise<Loaded> {
  if (!cache || fresh) cache = fetch("/api/finance/nominal-codes").then(r => (r.ok ? r.json() : { codes: [], categories: {} })).catch(() => ({ codes: [], categories: {} }));
  return cache;
}
export function useNominals(): Loaded | null {
  const [d, setD] = useState<Loaded | null>(null);
  useEffect(() => { let live = true; void loadNominals().then(x => { if (live) setD(x); }); return () => { live = false; }; }, []);
  return d;
}

type Props = {
  value: string | null | undefined;
  onChange: (code: string | null) => void;
  /** What a blank choice means, e.g. "Category default (7400 Travelling)". */
  blankLabel?: string;
  /** Income codes (4000s) for sales, cost codes for everything else; both when not set. */
  side?: "income" | "cost";
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  disabled?: boolean;
};

export default function NominalSelect({ value, onChange, blankLabel = "None", side, className, style, ariaLabel = "Nominal code", disabled }: Props) {
  const d = useNominals();
  const codes = (d?.codes ?? []).filter(n => isPostable(n.code) && (!side || (side === "income" ? n.code < "5000" : n.code >= "5000")));
  // A code that's been hidden (or isn't on the list) still shows when something's already coded to it
  const missing = value && !codes.some(n => n.code === value);
  return (
    <select aria-label={ariaLabel} className={className} style={style} disabled={disabled} value={value ?? ""} onChange={e => onChange(e.target.value || null)}>
      <option value="">{blankLabel}</option>
      {missing && <option value={value!}>{nominalLabel(value, d?.codes ?? [])}</option>}
      {codes.map(n => <option key={n.code} value={n.code}>{n.code} {n.name}</option>)}
    </select>
  );
}
