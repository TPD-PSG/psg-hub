"use client";
// New Production: the same settings as Edit on a production (app/productions/ProductionFields), so
// everything can be set up front. A logo picked here is uploaded once the production exists.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ProductionFields, useProductionLists, BLANK_PROD, type ProdForm } from "../ProductionFields";

export default function NewProductionPage() {
  const router = useRouter();
  const lists = useProductionLists();
  const [form, setForm] = useState<ProdForm>(BLANK_PROD);
  const [logo, setLogo] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    const res = await fetch("/api/productions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok || !data.id) { setError(data.error ?? "Couldn't create the production. Try again."); setSaving(false); return; }
    if (logo) {
      const fd = new FormData();
      fd.append("logo", logo);
      await fetch(`/api/productions/${data.id}/logo`, { method: "POST", body: fd }).catch(() => null); // the production is made either way; the logo can be added from Edit
    }
    router.push(`/productions/${data.id}`);
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold mb-6 text-white">New Production</h1>
      <form onSubmit={submit} className="rounded-lg border p-6 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <ProductionFields form={form} set={patch => setForm(f => ({ ...f, ...patch }))} lists={lists} logo={
          <div className="flex items-center gap-2 flex-wrap">
            <label className="cursor-pointer text-xs px-3 py-1.5 rounded border hover:bg-white/5 transition-colors" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
              {logo ? "Choose another" : "Choose a logo"}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={e => setLogo(e.target.files?.[0] ?? null)} />
            </label>
            {logo && <>
              <span className="text-xs text-white truncate max-w-[14rem]">{logo.name}</span>
              <button type="button" onClick={() => setLogo(null)} className="text-xs text-red-400">Remove</button>
            </>}
          </div>
        } />
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={saving} className="text-white px-5 py-2 rounded text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity" style={{ backgroundColor: "var(--psg-blue)" }}>
            {saving ? "Creating…" : "Create Production"}
          </button>
          <button type="button" onClick={() => router.back()} className="px-5 py-2 rounded text-sm font-medium border hover:bg-white/5 transition-colors" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
