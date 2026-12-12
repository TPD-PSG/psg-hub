// Sales invoice settings (6 Dec 2026): the one shared number run (prefix and next number, to carry
// on from Sage 50), a note at the foot of every invoice, and each bank account's details to print.
"use client";
import { useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { inp, inpStyle } from "./financeTypes";

type Bank = { entityId: number; name: string; accountName: string; sortCode: string; accountNumber: string; iban: string };
type From = { name: string; address: string; phone: string; email: string; vatNumber: string; companyNumber: string };
type S = { prefix: string; next: number | string; footer: string; from: From; set: boolean; preview: string; lastNumber: string | null; banks: Bank[]; canChangeBanks?: boolean; bankHistory?: { at: string; company: string; before: string | null; after: string | null; by: string | null }[] };

export default function InvoiceSettings({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<S | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/finance/invoice-settings").then(r => (r.ok ? r.json() : null)).then(d => { if (live && d) setS(d); }).catch(() => {});
    return () => { live = false; };
  }, []);
  async function save() {
    if (!s) return;
    setSaving(true);
    const r = await fetch("/api/finance/invoice-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefix: s.prefix, next: Number(s.next), footer: s.footer, from: s.from, banks: s.banks }) });
    setSaving(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't save"); return; }
    onClose();
  }
  const setFrom = (patch: Partial<From>) => setS(x => (x ? { ...x, from: { ...x.from, ...patch } } : x));
  const setBank = (i: number, patch: Partial<Bank>) => setS(x => (x ? { ...x, banks: x.banks.map((b, j) => (j === i ? { ...b, ...patch } : b)) } : x));
  const lab = "block text-xs font-medium mb-1";

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-label="Invoice settings">
      <div className="rounded-xl shadow-2xl w-full max-w-xl border" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
          <h2 className="font-semibold text-white">Invoice settings</h2>
          <button onClick={onClose} aria-label="Close" className="text-xl leading-none hover:text-white" style={{ color: "var(--psg-muted)" }}>×</button>
        </div>
        {!s ? <div className="p-6 text-sm" style={{ color: "var(--psg-muted)" }}>Loading…</div> : (
          <div className="px-5 py-4 space-y-5 max-h-[75vh] overflow-y-auto">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-white">Numbers</h3>
              <p className="text-xs" style={{ color: "var(--psg-muted)" }}>One run for all the companies (one VAT registration). Set the next number to carry on from Sage 50. A draft only gets its number when it&apos;s sent or numbered.</p>
              {!s.set && <p className="text-xs" style={{ color: "#f59e0b" }}>Not set yet: check the next number before the first invoice goes out.</p>}
              <div className="grid grid-cols-3 gap-3 items-end">
                <label className={lab} style={{ color: "var(--psg-muted)" }}>Prefix<input className={inp} style={inpStyle} value={s.prefix} onChange={e => setS({ ...s, prefix: e.target.value })} placeholder="blank, like Sage" /></label>
                <label className={lab} style={{ color: "var(--psg-muted)" }}>Next number<input type="number" min="1" className={inp} style={inpStyle} value={s.next} onChange={e => setS({ ...s, next: e.target.value })} /></label>
                <div className="text-sm pb-2" style={{ color: "var(--psg-muted)" }}>Next: <span className="text-white font-mono">{s.prefix}{s.next}</span></div>
              </div>
              {s.lastNumber && <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Last one given: <span className="font-mono">{s.lastNumber}</span></p>}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-white">Our details on invoices</h3>
              <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Printed top left of every invoice and credit note, as on the Sage invoices.</p>
              <label className={lab} style={{ color: "var(--psg-muted)" }}>Company name<input className={inp} style={inpStyle} value={s.from.name} onChange={e => setFrom({ name: e.target.value })} /></label>
              <label className={lab} style={{ color: "var(--psg-muted)" }}>Address (one line each)<textarea rows={4} className={inp} style={inpStyle} value={s.from.address} onChange={e => setFrom({ address: e.target.value })} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className={lab} style={{ color: "var(--psg-muted)" }}>Phone<input className={inp} style={inpStyle} value={s.from.phone} onChange={e => setFrom({ phone: e.target.value })} /></label>
                <label className={lab} style={{ color: "var(--psg-muted)" }}>Email<input type="email" className={inp} style={inpStyle} value={s.from.email} onChange={e => setFrom({ email: e.target.value })} /></label>
                <label className={lab} style={{ color: "var(--psg-muted)" }}>VAT registration no.<input className={inp} style={inpStyle} value={s.from.vatNumber} onChange={e => setFrom({ vatNumber: e.target.value })} /></label>
                <label className={lab} style={{ color: "var(--psg-muted)" }}>Company no. (optional)<input className={inp} style={inpStyle} value={s.from.companyNumber} onChange={e => setFrom({ companyNumber: e.target.value })} /></label>
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-white">Bank details on invoices</h3>
              <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Companies that share a bank account (Cash flow › Shared bank accounts) print the same details. Only admins can change these; every change is kept below and all admins are told.</p>
              {s.banks.map((b, i) => (
                <div key={b.entityId} className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
                  <div className="text-sm text-white">{b.name}</div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={lab} style={{ color: "var(--psg-muted)" }}>Account name<input className={inp} style={inpStyle} value={b.accountName} disabled={!s.canChangeBanks} onChange={e => setBank(i, { accountName: e.target.value })} /></label>
                    <label className={lab} style={{ color: "var(--psg-muted)" }}>Sort code<input className={inp} style={inpStyle} inputMode="numeric" value={b.sortCode} disabled={!s.canChangeBanks} onChange={e => setBank(i, { sortCode: e.target.value })} placeholder="12-34-56" /></label>
                    <label className={lab} style={{ color: "var(--psg-muted)" }}>Account number<input className={inp} style={inpStyle} inputMode="numeric" value={b.accountNumber} disabled={!s.canChangeBanks} onChange={e => setBank(i, { accountNumber: e.target.value })} /></label>
                    <label className={lab} style={{ color: "var(--psg-muted)" }}>IBAN (optional)<input className={inp} style={inpStyle} value={b.iban} disabled={!s.canChangeBanks} onChange={e => setBank(i, { iban: e.target.value })} /></label>
                  </div>
                </div>
              ))}
              {!s.banks.length && <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Add your companies under Admin first.</p>}
              {!!s.bankHistory?.length && (
                <div className="text-xs space-y-0.5" style={{ color: "var(--psg-muted)" }}>
                  <div className="font-medium">Changes</div>
                  {s.bankHistory.map((h, i) => <div key={i}>{new Date(h.at).toLocaleDateString("en-GB")} · {h.company}: {h.before} → {h.after}{h.by ? ` · ${h.by}` : ""}</div>)}
                </div>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-white">Note at the foot of every invoice</h3>
              <textarea rows={3} className={inp} style={inpStyle} value={s.footer} onChange={e => setS({ ...s, footer: e.target.value })} placeholder="e.g. Late payments may be charged interest under the Late Payment of Commercial Debts Act." />
                          </section>

            <div className="flex gap-3 pt-1">
              <button onClick={save} disabled={saving} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : "Save"}</button>
              <button onClick={onClose} className="border px-4 py-2 rounded text-sm hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
