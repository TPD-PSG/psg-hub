"use client";

// Assets stage 8 (15 Dec 2026): on an asset's page. Where it's out (a show or site), and asking to move
// it into Kit and stock (a director approves; it keeps its label as the kit barcode).
import Link from "next/link";
import { useState } from "react";
import { fmtDate } from "@/lib/format";
import { btn, btnMain, inp, lbl, muted, send, type AssetRow } from "./ui";

export default function AssetMove({ asset, onDone }: { asset: AssetRow; onDone: () => Promise<void> | void }) {
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState<{ id: number; name: string; entityId: number }[] | null>(null);
  const [f, setF] = useState({ productId: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const out = asset.outs?.[0];
  const canMove = ["in_use", "spare", "repair"].includes(asset.status) && !asset.issues?.length && !out;
  async function start() {
    setOpen(true);
    if (!products) { const j = await fetch("/api/assets/out").then(r => (r.ok ? r.json() : null)).catch(() => null); setProducts((j?.products ?? []).filter((p: { entityId: number }) => p.entityId === asset.entityId)); }
  }
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try { if (await send("/api/assets/moves", "POST", { toKit: { assetId: asset.id, ...f } })) { setOpen(false); await onDone(); } } finally { setBusy(false); }
  }
  if (!out && !canMove) return null;
  return (
    <div className="flex flex-col gap-2">
      {out && <p className="text-sm m-0 text-white">Out on <strong>{out.production?.name ?? out.site}</strong> since {fmtDate(out.outAt)}{out.dueBack ? `, due back ${fmtDate(out.dueBack)}` : ""}. <Link href={out.production ? `/assets/out?show=${out.production.id}` : "/assets/out"} style={{ color: "#C9D2F0" }}>Scan it back</Link></p>}
      {canMove && !open && <span><button type="button" onClick={() => void start()} style={btn}>Move to Kit and stock</button></span>}
      {open && (
        <form onSubmit={ask} className="flex flex-wrap gap-2 items-end p-3 rounded-lg" style={{ background: "rgba(255,255,255,0.04)" }}>
          <label className={lbl}>It becomes a unit of
            <select value={f.productId} onChange={e => setF(x => ({ ...x, productId: e.target.value }))} required style={{ ...inp, minWidth: 220 }}>
              <option value="">{products ? (products.length ? "Pick the kit item…" : "No kit items for this company") : "Loading…"}</option>
              {products?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className={lbl}>Why<input value={f.reason} onChange={e => setF(x => ({ ...x, reason: e.target.value }))} required style={{ ...inp, minWidth: 240 }} maxLength={1000} /></label>
          <button type="submit" disabled={busy} style={btnMain}>Ask a director</button>
          <button type="button" onClick={() => setOpen(false)} style={btn}>Cancel</button>
          <span className="text-xs basis-full" style={muted}>Its label {asset.number} becomes its kit barcode, so it doesn&apos;t need a new one.</span>
        </form>
      )}
    </div>
  );
}
