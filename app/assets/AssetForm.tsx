"use client";

// Assets (15 Dec 2026): add or change an asset. Vehicles also take their Night Run link (Toby: listed
// here, details kept in Night Run).
import { useEffect, useState } from "react";
import { ASSET_STATUS, ASSET_TYPES } from "@/lib/assetsCore";
import { btn, btnMain, companyShort, inp, lbl, send, type AssetRow, type CompanyOpt } from "./ui";

export type Options = { companies: CompanyOpt[]; suppliers: { id: number; name: string }[]; locations: string[]; staff: { id: number; name: string }[]; seeValue: boolean };
const day = (s: string | null | undefined) => (s ? s.slice(0, 10) : "");
const str = (n: number | null | undefined) => (n == null ? "" : String(n));

export function useOptions() {
  const [o, setO] = useState<Options | null>(null);
  useEffect(() => { fetch("/api/assets/options").then(r => (r.ok ? r.json() : null)).then(setO).catch(() => setO(null)); }, []);
  return o;
}

export default function AssetForm({ asset, onSaved, onCancel }: { asset?: AssetRow; onSaved: (a: AssetRow) => void; onCancel?: () => void }) {
  const o = useOptions();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState(() => ({
    number: asset?.number ?? "", entityId: str(asset?.entityId), type: asset?.type ?? "it", name: asset?.name ?? "", make: asset?.make ?? "", model: asset?.model ?? "", serial: asset?.serial ?? "",
    supplierId: str(asset?.supplierId), supplierName: asset?.supplierId ? "" : asset?.supplierName ?? "", boughtAt: day(asset?.boughtAt), cost: str(asset?.cost), warrantyEnd: day(asset?.warrantyEnd),
    sageRef: asset?.sageRef ?? "", replacementValue: str(asset?.replacementValue), location: asset?.location ?? "", status: asset?.status ?? "in_use", nightRunRef: asset?.nightRunRef ?? "", notes: asset?.notes ?? "",
  }));
  const set = (k: keyof typeof f, v: string) => setF(x => ({ ...x, [k]: v }));
  const entityId = f.entityId || String(o?.companies[0]?.id ?? "");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, entityId: Number(entityId), supplierId: f.supplierId ? Number(f.supplierId) : null, supplierName: f.supplierId ? null : f.supplierName, nightRunRef: f.type === "vehicle" ? f.nightRunRef : null, number: f.number || undefined };
      const j = asset ? await send(`/api/assets/${asset.id}`, "PATCH", body) : await send("/api/assets", "POST", { ...body, number: undefined });
      if (j?.asset) onSaved(j.asset);
    } finally { setBusy(false); }
  }
  const field = (k: keyof typeof f, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={lbl}>{label}<input value={f[k]} onChange={e => set(k, e.target.value)} style={inp} {...extra} /></label>
  );
  return (
    <form onSubmit={save} className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
      <label className={lbl}>Company
        <select value={entityId} onChange={e => set("entityId", e.target.value)} style={inp} required>
          {!o && <option value="">Loading…</option>}
          {o?.companies.map(c => <option key={c.id} value={c.id}>{c.name}{c.shortName ? ` (${companyShort(c)})` : ""}</option>)}
        </select>
      </label>
      <label className={lbl}>Type
        <select value={f.type} onChange={e => set("type", e.target.value)} style={inp}>
          {Object.entries(ASSET_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      {field("name", "Name", { required: true, placeholder: "Dell Latitude laptop", maxLength: 200 })}
      {field("make", "Make", { placeholder: "Dell" })}
      {field("model", "Model", { placeholder: "Latitude 5440" })}
      {field("serial", "Serial number")}
      <label className={lbl}>Supplier
        <select value={f.supplierId} onChange={e => set("supplierId", e.target.value)} style={inp}>
          <option value="">Not on the supplier register</option>
          {o?.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      {!f.supplierId && field("supplierName", "Or type who it came from", { placeholder: "Amazon" })}
      {field("boughtAt", "Date bought", { type: "date" })}
      {field("cost", "Cost, ex VAT (£)", { inputMode: "decimal" })}
      {field("warrantyEnd", "Warranty ends", { type: "date" })}
      {field("replacementValue", "Replacement value (£)", { inputMode: "decimal", title: "For the insurance list" })}
      {field("sageRef", "Sage fixed-asset ref")}
      <label className={lbl}>Where it lives
        <input value={f.location} onChange={e => set("location", e.target.value)} list="asset-places" placeholder="Office, Unit 2, TWS workshop…" style={inp} maxLength={120} />
        <datalist id="asset-places">{o?.locations.map(l => <option key={l} value={l} />)}</datalist>
      </label>
      <label className={lbl}>Status
        <select value={f.status} onChange={e => set("status", e.target.value)} style={inp}>
          {Object.entries(ASSET_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      {f.type === "vehicle" && field("nightRunRef", "Night Run vehicle (registration or link)", { placeholder: "AB12 CDE", title: "Vehicle details, MOT and service stay in Night Run" })}
      {asset && field("number", "Asset number", { title: "Change it only to match an old tag; print a new label after" })}
      <label className={lbl} style={{ gridColumn: "1 / -1" }}>Notes<textarea value={f.notes} onChange={e => set("notes", e.target.value)} rows={3} style={inp} maxLength={2000} /></label>
      <div className="flex gap-2" style={{ gridColumn: "1 / -1" }}>
        <button type="submit" disabled={busy || !o} style={btnMain}>{busy ? "Saving…" : asset ? "Save changes" : "Add to the register"}</button>
        {onCancel && <button type="button" onClick={onCancel} style={btn}>Cancel</button>}
      </div>
    </form>
  );
}
