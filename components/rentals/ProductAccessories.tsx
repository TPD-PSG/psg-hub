"use client";
// A product's accessories (5 Dec 2026): other kit that goes out with it, so many per unit. On a hire
// they're added under it automatically and free. Each accessory is a product in Kit in its own right.
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { input, muted } from "@/lib/twsUi";
import KitPicker from "./KitPicker";
import type { Product } from "./format";

export type Acc = { accessoryId: number; quantity: number; accessory: { id: number; name: string; category: string | null } };

export default function ProductAccessories({ productId, productName, initial, products, usedBy, onSaved }: {
  productId: number; productName: string; initial: Acc[]; products: Product[];
  usedBy: { quantity: number; product: { id: number; name: string } }[];
  onSaved?: () => void;
}) {
  const [list, setList] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function save(next: Acc[], msg: string) {
    setBusy(true);
    try {
      const r = await fetch(`/api/rentals/products/${productId}/accessories`, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessories: next.map(a => ({ productId: a.accessoryId, quantity: a.quantity })) }) }).catch(() => null);
      if (!r) { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); return; }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(d.error ?? "That didn't save. Try again."); return; }
      setList(d.accessories); setNote(msg); onSaved?.();
    } finally { setBusy(false); }
  }
  const choices = products.filter(p => p.id !== productId && !list.some(a => a.accessoryId === p.id));
  const add = (pid: number, n: number) => {
    const p = products.find(x => x.id === pid);
    if (!p) return;
    void save([...list, { accessoryId: pid, quantity: Math.min(100, n), accessory: { id: p.id, name: p.name, category: p.category } }], `✓ ${p.name} added as an accessory`);
  };
  return (
    <div className="flex flex-col gap-2" aria-label="Accessories">
      <h3 className="font-bold text-sm">Accessories</h3>
      <p className="text-xs" style={muted}>Kit that goes out with every {productName}. Adding it to a hire adds these under it, free. Each accessory is its own product in Kit, so it&apos;s counted and held like any kit.</p>
      {list.length === 0 && <p className="text-sm" style={muted}>None yet.</p>}
      {list.map((a, i) => (
        <div key={a.accessoryId} className="flex items-center gap-2 flex-wrap text-sm">
          <input aria-label={`How many ${a.accessory.name} per ${productName}`} style={{ ...input, width: 60, padding: "4px 6px" }} inputMode="numeric" defaultValue={a.quantity} disabled={busy}
            onBlur={e => { const n = Math.max(1, Math.min(100, parseInt(e.target.value) || 1)); if (n !== a.quantity) void save(list.map((x, j) => (j === i ? { ...x, quantity: n } : x)), `✓ ${a.accessory.name}: ${n} per unit`); else e.target.value = String(a.quantity); }} />
          <span className="flex-1 min-w-[140px]"><strong>{a.accessory.name}</strong> <span style={muted}>per unit{a.accessory.category ? ` · ${a.accessory.category}` : ""}</span></span>
          <button type="button" disabled={busy} className="text-xs font-semibold px-1" style={{ color: "var(--tws-bad-ink)" }} aria-label={`Remove ${a.accessory.name} as an accessory`}
            onClick={() => void save(list.filter((_, j) => j !== i), `✓ ${a.accessory.name} removed`)}>Remove</button>
        </div>
      ))}
      {list.length < 30 && <KitPicker products={choices} usedOf={() => 0} onAdd={add} compact />}
      {note && <p role="status" className="text-xs" style={muted}>{note}</p>}
      {usedBy.length > 0 && <p className="text-xs" style={muted}>This is an accessory of {usedBy.map(u => `${u.product.name} (${u.quantity} per unit)`).join(", ")}.</p>}
    </div>
  );
}
