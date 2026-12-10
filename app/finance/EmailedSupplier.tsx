"use client";
// Who an emailed invoice is from (10 Dec 2026), on the Emailed in screen. A supplier already in the
// register is found without asking (same name, email or company domain). Someone new has their details
// read off the invoice by AI, ready to check; filing the invoice adds them to the Supplier Register.
import { useEffect, useState } from "react";
import type { SupplierProposal } from "@/lib/supplierFromInvoice";
import { SUPPLIER_CATEGORIES } from "@/lib/supplierName";

export type SupplierChoice = { supplierId: number } | { newSupplier: Record<string, unknown> } | Record<string, never>;

const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Got = { match?: { id: number; name: string; why: string }; proposal?: SupplierProposal; near?: { id: number; name: string }[]; readOk?: boolean; error?: string };
type Draft = Omit<SupplierProposal, "bank" | "termsDays"> & { termsDays: string; accountName: string; sortCode: string; accountNumber: string };

export default function EmailedSupplier({ invoiceId, disabled, onChange }: { invoiceId: number; disabled: boolean; onChange: (c: SupplierChoice) => void }) {
  const [got, setGot] = useState<Got | null>(null);
  const [mode, setMode] = useState<"match" | "new" | "pick" | "none">("none");
  const [pickId, setPickId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [all, setAll] = useState<{ id: number; name: string }[] | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/emailed-invoices/${invoiceId}/supplier`).then(r => r.json().catch(() => ({ error: "Couldn't check the register" }))).then((j: Got) => {
      if (!live) return;
      setGot(j);
      if (j.match) { setMode("match"); setPickId(j.match.id); }
      else if (j.proposal) {
        const p = j.proposal;
        setDraft({ name: p.name, category: p.category, contactName: p.contactName ?? "", email: p.email ?? "", phone: p.phone ?? "", website: p.website ?? "", address: p.address ?? "", vatNumber: p.vatNumber ?? "", companyNumber: p.companyNumber ?? "", termsDays: p.termsDays ? String(p.termsDays) : "", accountName: p.bank.accountName ?? "", sortCode: p.bank.sortCode ?? "", accountNumber: p.bank.accountNumber ?? "" } as Draft);
        setMode("new");
      }
    }).catch(() => live && setGot({ error: "Couldn't check the register" }));
    return () => { live = false; };
  }, [invoiceId]);

  // Tell the form what filing should do
  useEffect(() => {
    if (mode === "match" || mode === "pick") onChange(pickId ? { supplierId: pickId } : {});
    else if (mode === "new" && draft) {
      const { accountName, sortCode, accountNumber, ...rest } = draft;
      onChange({ newSupplier: { ...rest, bank: sortCode || accountNumber ? { accountName: accountName || draft.name, sortCode, accountNumber, receiverType: "BUSINESS" } : null } });
    } else onChange({});
  }, [mode, pickId, draft, onChange]);

  function choosePick() {
    setMode("pick");
    if (!all) fetch("/api/suppliers").then(r => (r.ok ? r.json() : [])).then((j: { id: number; name: string }[]) => setAll(Array.isArray(j) ? j.map(s => ({ id: s.id, name: s.name })) : [])).catch(() => setAll([]));
  }
  const set = (p: Partial<Draft>) => setDraft(d => (d ? { ...d, ...p } : d));
  const box = (k: keyof Draft, label: string, wide = false, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={`block text-xs ${wide ? "sm:col-span-2" : ""}`} style={muted}>{label}
      <input className={inp} style={inpStyle} value={draft?.[k] ?? ""} disabled={disabled} onChange={e => set({ [k]: e.target.value } as Partial<Draft>)} autoComplete="off" {...extra} /></label>
  );

  if (!got) return <p className="text-xs" style={muted}>Looking for them in the Supplier Register…</p>;
  if (got.error && !got.match && !got.proposal) return <p className="text-xs" style={{ color: "#fbbf24" }}>{got.error}. Filing still links them if the name matches a supplier.</p>;

  return (
    <div className="rounded border p-3 space-y-2 text-sm" style={{ borderColor: mode === "new" ? "rgba(52,211,153,0.4)" : "var(--psg-card-border)" }}>
      {mode === "match" && got.match && (
        <p className="text-xs flex flex-wrap items-center gap-x-3 gap-y-1" style={muted}>
          <span><span style={{ color: "#34d399" }}>✓</span> In the Supplier Register: <span className="text-white">{got.match.name}</span> (found by {got.match.why})</span>
          {!disabled && <button type="button" className="text-blue-400" onClick={choosePick}>Not them?</button>}
        </p>
      )}

      {mode === "new" && draft && (
        <>
          <p className="text-xs" style={muted}><span className="text-white font-medium">New supplier.</span> They&apos;re not in the Supplier Register, so filing this adds them with the details below{got.readOk ? ", read off the invoice" : ""}. Check them against the invoice first.</p>
          {!got.readOk && <p className="text-xs" style={{ color: "#fbbf24" }}>Their details couldn&apos;t be read off the invoice: fill in what you need.</p>}
          {!!got.near?.length && (
            <p className="text-xs flex flex-wrap items-center gap-2" style={{ color: "#fbbf24" }}>Or is it one you have?
              {got.near.map(n => <button key={n.id} type="button" disabled={disabled} className="px-2 py-0.5 rounded border text-white" style={{ borderColor: "#fbbf24" }} onClick={() => { setPickId(n.id); setMode("pick"); setAll(a => a ?? got.near ?? []); }}>{n.name}</button>)}
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {box("name", "Name", true)}
            <label className="block text-xs" style={muted}>Category
              <select className={inp} style={inpStyle} value={draft.category} disabled={disabled} onChange={e => set({ category: e.target.value })}>
                {SUPPLIER_CATEGORIES.map(c => <option key={c} value={c}>{cap(c)}</option>)}
              </select></label>
            {box("termsDays", "Pays in (days)", false, { inputMode: "numeric", placeholder: "30" })}
            {box("contactName", "Contact")}
            {box("phone", "Phone")}
            {box("email", "Email")}
            {box("website", "Website")}
            {box("address", "Address", true)}
            {box("vatNumber", "VAT number")}
            {box("companyNumber", "Company number")}
          </div>
          <p className="text-xs pt-1" style={muted}>Bank details (for the Wise payment run). Leave them empty if the invoice doesn&apos;t show any.</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {box("accountName", "Name on the account")}
            {box("sortCode", "Sort code", false, { inputMode: "numeric", placeholder: "12-34-56" })}
            {box("accountNumber", "Account number", false, { inputMode: "numeric", placeholder: "8 numbers" })}
          </div>
          {!disabled && <p className="text-xs flex flex-wrap gap-3"><button type="button" className="text-blue-400" onClick={choosePick}>It&apos;s a supplier we already have</button><button type="button" className="text-blue-400" onClick={() => setMode("none")}>Don&apos;t add them</button></p>}
        </>
      )}

      {mode === "pick" && (
        <div className="space-y-1">
          <label className="block text-xs" style={muted}>Which supplier is it?
            <select className={inp} style={inpStyle} value={pickId ?? ""} disabled={disabled} onChange={e => setPickId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{all ? "Pick the supplier…" : "Loading…"}</option>
              {(all ?? []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></label>
          {!disabled && <p className="text-xs flex flex-wrap gap-3">
            {got.match && <button type="button" className="text-blue-400" onClick={() => { setPickId(got.match!.id); setMode("match"); }}>Back to {got.match.name}</button>}
            {draft && <button type="button" className="text-blue-400" onClick={() => setMode("new")}>Add them as a new supplier instead</button>}
          </p>}
        </div>
      )}

      {mode === "none" && (
        <p className="text-xs flex flex-wrap gap-3" style={muted}>Not linked to a supplier: it&apos;ll show under Purchase › Link them.
          {!disabled && draft && <button type="button" className="text-blue-400" onClick={() => setMode("new")}>Add them as a new supplier</button>}
          {!disabled && <button type="button" className="text-blue-400" onClick={choosePick}>Pick a supplier</button>}
        </p>
      )}
    </div>
  );
}
