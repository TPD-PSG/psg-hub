"use client";
// Company details (14 Dec 2026): a company's logo, legal name, numbers, addresses and contact details in
// one place, for admins. Tender forms and invoices read these. Bank details are shown masked and change
// in Finance › Sales invoices › Invoice settings, where every change is kept and all admins are told.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";

type D = {
  id: number; name: string; hasLogo: boolean; legalName: string; companyNumber: string; vatNumber: string; registeredAddress: string;
  documentAddress: string; phone: string; email: string; website: string;
  bank: { sharedWith: string | null; accountName: string | null; sortCode: string | null; accountNumber: string | null; iban: string | null; set: boolean };
};
const inp = "w-full rounded px-2 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const fail = async (r: Response | null) => { await alertDialog((await r?.json().catch(() => null))?.error ?? "Couldn't reach the Hub. Check your connection and try again."); };

export default function CompanyDetails({ entityId, onLogoChange }: { entityId: number; onLogoChange?: () => void }) {
  const [d, setD] = useState<D | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [v, setV] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/entities/${entityId}/details`).then(r => (r.ok ? r.json() : null)).then(j => { if (live) setD(j); }).catch(() => {});
    return () => { live = false; };
  }, [entityId]);
  if (!d) return <p className="text-xs p-4" style={muted}>Loading company details…</p>;
  const set = (patch: Partial<D>) => { setD({ ...d, ...patch }); setSaved(false); };
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch(`/api/entities/${entityId}/details`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return fail(r);
    setD(await r.json()); setSaved(true);
  }
  async function upload(f: File) {
    const fd = new FormData(); fd.append("logo", f);
    const r = await fetch(`/api/entities/${entityId}/logo`, { method: "POST", body: fd }).catch(() => null);
    if (!r?.ok) return fail(r);
    setD(x => (x ? { ...x, hasLogo: true } : x)); setV(x => x + 1); onLogoChange?.();
  }
  async function removeLogo() {
    if (!await confirmDialog(`Remove ${d!.name}'s logo?`)) return;
    const r = await fetch(`/api/entities/${entityId}/logo`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return fail(r);
    setD(x => (x ? { ...x, hasLogo: false } : x)); onLogoChange?.();
  }
  const field = (k: keyof D, label: string, opts: { area?: boolean; placeholder?: string; wide?: boolean } = {}) => (
    <div className={opts.wide ? "md:col-span-2" : ""}>
      <label htmlFor={`cd-${k}-${entityId}`} className="block text-xs mb-1" style={muted}>{label}</label>
      {opts.area
        ? <textarea id={`cd-${k}-${entityId}`} rows={3} className={inp} style={inpStyle} value={String(d[k] ?? "")} placeholder={opts.placeholder} onChange={e => set({ [k]: e.target.value } as Partial<D>)} />
        : <input id={`cd-${k}-${entityId}`} className={inp} style={inpStyle} value={String(d[k] ?? "")} placeholder={opts.placeholder} onChange={e => set({ [k]: e.target.value } as Partial<D>)} />}
    </div>
  );
  const b = d.bank;
  return (
    <form onSubmit={save} aria-label={`${d.name} company details`} className="rounded-lg border p-4 grid gap-3 md:grid-cols-2" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.02)" }}>
      <p className="md:col-span-2 text-xs" style={muted}>{d.name}&apos;s details, in one place. Tender forms, invoices and quotes use them.</p>
      <div className="md:col-span-2 flex items-center gap-3">
        <span className="text-xs" style={muted}>Logo</span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {d.hasLogo ? <img src={`/api/entities/${entityId}/logo?v=${v}`} alt={`${d.name} logo`} className="h-10 w-auto max-w-[140px] bg-white rounded p-1 object-contain" /> : <span className="text-xs" style={muted}>None yet</span>}
        <button type="button" className="text-xs text-blue-400" onClick={() => file.current?.click()}>{d.hasLogo ? "Replace" : "Upload"}</button>
        {d.hasLogo && <button type="button" className="text-xs text-red-400" onClick={removeLogo}>Remove</button>}
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={`${d.name} logo file`} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
        <span className="text-xs" style={muted}>PNG, JPEG or WebP, under 1 MB</span>
      </div>
      {field("legalName", "Legal name", { placeholder: "Production Solutions Group Ltd" })}
      {field("companyNumber", "Company number", { placeholder: "01234567" })}
      {field("vatNumber", "VAT number", { placeholder: "GB 123 4567 89" })}
      {field("phone", "Phone")}
      {field("email", "Email")}
      {field("website", "Website")}
      {field("registeredAddress", "Registered office", { area: true })}
      {field("documentAddress", "Address on its quotes and documents", { area: true })}
      <div className="md:col-span-2 rounded border p-3 text-xs space-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
        <div className="font-semibold text-white">Bank details on invoices</div>
        {b.sharedWith && <div style={muted}>Uses {b.sharedWith}&apos;s bank account.</div>}
        {b.set
          ? <div className="text-white">{[b.accountName, b.sortCode, b.accountNumber, b.iban ? `IBAN ${b.iban}` : null].filter(Boolean).join(" · ")}</div>
          : <div style={muted}>Not set yet.</div>}
        <div style={muted}>To change them, open <Link href="/finance?tab=sales" className="text-blue-400">Finance › Sales invoices</Link> and its Invoice settings. Every change there is kept, and all admins are told.</div>
      </div>
      <div className="md:col-span-2 flex items-center gap-3">
        <button type="submit" disabled={busy} className="text-sm px-4 py-1.5 rounded font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save details"}</button>
        {saved && <span className="text-xs" role="status" style={{ color: "#86efac" }}>✓ Saved</span>}
      </div>
    </form>
  );
}
