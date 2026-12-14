"use client";
import { alertDialog } from "@/components/Dialogs";
// New Production: the same settings as Edit on a production (app/productions/ProductionFields), so
// everything can be set up front. A logo picked here is uploaded once the production exists.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ProductionFields, useProductionLists, BLANK_PROD, type ProdForm } from "../ProductionFields";

export default function NewProductionPage() {
  const router = useRouter();
  const lists = useProductionLists();
  const [form, setForm] = useState<ProdForm>(BLANK_PROD);
  const [logo, setLogo] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The company is required and starts as Production Solutions Group once the list arrives (14 Dec 2026)
  const psgId = lists.entities.find(en => !en.archived && (/^production solutions group$/i.test(en.name.trim()) || en.shortName === "PSG"))?.id;
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off default once the company list loads
    if (!picked && psgId && !form.entityId) setForm(f => ({ ...f, entityId: String(psgId) }));
  }, [psgId, picked, form.entityId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    const res = await fetch("/api/productions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok || !data.id) { setError(data.error ?? "Couldn't create the production. Try again."); setSaving(false); return; }
    if (logo) {
      const fd = new FormData();
      fd.append("logo", logo);
      // The production is made either way; a logo that didn't go up is said, not dropped silently (round 4 audit)
      const up = await fetch(`/api/productions/${data.id}/logo`, { method: "POST", body: fd }).catch(() => null);
      if (!up?.ok) {
        const why = up ? ((await up.json().catch(() => ({}))) as { error?: string }).error : null;
        await alertDialog(`The production is made, but the logo didn't upload${why ? ` (${why})` : ""}. Add it from Edit on the production.`);
      }
    }
    router.push(`/productions/${data.id}`);
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold mb-6 text-white">New Production</h1>
      <form onSubmit={submit} className="rounded-lg border p-6 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <ProductionFields form={form} set={patch => { if ("entityId" in patch) setPicked(true); setForm(f => ({ ...f, ...patch })); }} lists={lists} requireEntity logo={
          <div className="flex items-center gap-2 flex-wrap">
            <label className="cursor-pointer text-sm px-3 py-2 rounded border font-medium text-white hover:bg-white/5 transition-colors focus-within:ring-2 focus-within:ring-blue-300" style={{ borderColor: "var(--psg-card-border)" }}>
              {logo ? "Choose another logo" : "Choose a logo (optional)"}
              {/* Hidden from view but still reachable with the keyboard (round 4 audit) */}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={e => setLogo(e.target.files?.[0] ?? null)} />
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
