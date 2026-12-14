"use client";

// Storage item type (14 Dec 2026): the usual types, Merchandise, or Other with your own words
import { ITEM_KINDS, isItemKind, MAX_KIND_TEXT } from "@/lib/storageItemsCore";

export default function KindPicker({ value, onChange, lbl, inp, muted }: {
  value: string; onChange: (kind: string) => void; lbl: string; inp: React.CSSProperties; muted: React.CSSProperties;
}) {
  // A typed-in type shows as Other with its words in the box; "" while the box is still empty
  const typed = !isItemKind(value);
  const pick = typed ? "other" : value;
  return (
    <>
      <label className={lbl} style={muted}>Type
        <select value={pick} onChange={e => onChange(e.target.value)} style={inp}>
          {Object.entries(ITEM_KINDS).map(([k, v]) => <option key={k} value={k}>{k === "other" ? "Other (type your own)" : v}</option>)}
        </select>
      </label>
      {pick === "other" && (
        <label className={lbl} style={muted}>What type?
          <input value={typed ? value : ""} maxLength={MAX_KIND_TEXT} onChange={e => onChange(e.target.value || "other")} placeholder="e.g. Rostra, flight cases" style={inp} />
        </label>
      )}
    </>
  );
}
