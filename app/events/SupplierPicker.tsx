"use client";

// Events stage 2.1: pick a supplier — events suppliers first, any in the Hub's register by search, or a name
// for one not in the Hub yet.
import { useEffect, useState } from "react";
import { inputStyle } from "./eventUi";

export type Picked = { supplierId: number | null; supplierName: string | null; label: string };
type Found = { id: number; name: string; category: string; eventsStatus: string | null };

export function SupplierPicker({ value, onChange, label = "Supplier" }: { value: Picked | null; onChange: (p: Picked | null) => void; label?: string }) {
  const [q, setQ] = useState(value?.label ?? "");
  const [found, setFound] = useState<Found[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      fetch(`/api/event-records/suppliers?find=${encodeURIComponent(q)}`).then(r => (r.ok ? r.json() : { found: [] })).then(d => setFound((d.found ?? []).sort((a: Found, b: Found) => Number(!!b.eventsStatus) - Number(!!a.eventsStatus)))).catch(() => setFound([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q, open]);
  return (
    <label className="flex flex-col text-xs gap-1" style={{ position: "relative" }}>{label}
      <input style={inputStyle} value={q} placeholder="Search suppliers, or type a new name"
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={e => { setQ(e.target.value); onChange(e.target.value.trim() ? { supplierId: null, supplierName: e.target.value.trim(), label: e.target.value } : null); }} />
      {open && found.length > 0 && (
        <span role="listbox" className="flex flex-col" style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 20, background: "var(--nl-panel-raised)", border: "1px solid var(--nl-border)", borderRadius: 6, maxHeight: 220, overflowY: "auto" }}>
          {found.map(f => (
            <button key={f.id} type="button" role="option" aria-selected={value?.supplierId === f.id} className="nl-focus text-left px-2 py-1.5 text-sm" style={{ background: "none", border: 0, color: "var(--nl-text)", cursor: "pointer" }}
              onMouseDown={e => e.preventDefault()} onClick={() => { onChange({ supplierId: f.id, supplierName: null, label: f.name }); setQ(f.name); setOpen(false); }}>
              {f.name} <span style={{ color: "var(--nl-text-muted)" }}>· {f.eventsStatus ? "events supplier" : f.category}</span>
            </button>
          ))}
        </span>
      )}
      {value && !value.supplierId && <span style={{ color: "var(--nl-text-muted)" }}>Not in the Hub yet: kept as a name.</span>}
    </label>
  );
}
