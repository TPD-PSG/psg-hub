"use client";
// A supplier's bank details (6 Dec 2026): Finance types them in from the supplier's own paperwork.
// Shown in full only here; every change is logged and the rest of Finance is told.
import { useEffect, useState } from "react";
import { fmtDate } from "@/lib/format";
import { alertDialog, confirmDialog } from "@/components/Dialogs";

type Bank = { accountName: string; sortCode: string; accountNumber: string; receiverType: string; changedAt: string; updatedBy: string | null; recent: boolean; byThemselves?: boolean; needsCheck?: boolean; checkedAt?: string | null; checkedBy?: string | null };
type Change = { at: string; what: string; before: string | null; after: string | null; by: string | null };

const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "px-3 py-1.5 rounded text-xs font-medium border disabled:opacity-50";

export default function SupplierBankForm({ supplierId, party, onSaved, onClose }: { supplierId: number; party: string; onSaved: () => void; onClose: () => void }) {
  const [bank, setBank] = useState<Bank | null>(null);
  const [history, setHistory] = useState<Change[]>([]);
  const [looks, setLooks] = useState<{ at: string; what: string; detail: string | null; by: string | null }[]>([]);
  const [form, setForm] = useState({ accountName: party, sortCode: "", accountNumber: "", receiverType: "BUSINESS" });
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/finance/suppliers/${supplierId}/bank`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(d => {
      if (!live || !d) return;
      setBank(d.bank); setHistory(d.history ?? []); setLooks(d.looks ?? []); setLoaded(true);
      if (d.bank) setForm({ accountName: d.bank.accountName, sortCode: d.bank.sortCode, accountNumber: d.bank.accountNumber, receiverType: d.bank.receiverType });
    }).catch(() => {});
    return () => { live = false; };
  }, [supplierId]);

  async function save() {
    setBusy(true); setErr("");
    const r = await fetch(`/api/finance/suppliers/${supplierId}/bank`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(j.error ?? "That didn't save"); return; }
    onSaved();
  }
  // They typed these themselves (8 Dec 2026): Finance rings them, then ticks it
  async function markChecked() {
    if (!(await confirmDialog(`Have you rung ${party} on a number you already had, and checked these details with them?`, { confirmLabel: "Yes, checked" }))) return;
    setBusy(true); setErr("");
    const r = await fetch(`/api/finance/suppliers/${supplierId}/bank`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ checked: true }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(j.error ?? "That didn't work"); return; }
    onSaved();
  }
  async function remove() {
    if (!(await confirmDialog(`Remove ${party}'s bank details? They'll need typing in again before they can go in a Wise file.`, { confirmLabel: "Remove", danger: true }))) return;
    const r = await fetch(`/api/finance/suppliers/${supplierId}/bank`, { method: "DELETE" });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "That didn't work"); return; }
    onSaved();
  }

  if (!loaded) return <p className="text-xs" style={muted}>Loading…</p>;
  return (
    <div className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
      {bank?.byThemselves
        ? <p className="text-xs" style={muted}>{party} typed these in themselves.{bank.checkedAt ? ` Checked by phone ${fmtDate(bank.checkedAt)}${bank.checkedBy ? ` by ${bank.checkedBy}` : ""}.` : ""}</p>
        : <p className="text-xs" style={muted}>Type these from {party}&apos;s own invoice or letterhead, or ask them to add their own in the crew app. If they&apos;ve emailed new details, ring them on a number you already had to check before saving.</p>}
      {bank?.needsCheck && (
        <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "#fbbf24" }}>
          <span>Not checked yet: ring them on a number you already had before paying.</span>
          <button type="button" disabled={busy} onClick={markChecked} className={btn} style={{ borderColor: "#fbbf24", color: "#fbbf24" }}>Mark as checked by phone</button>
        </div>
      )}
      {bank?.recent && <p className="text-xs" style={{ color: "#fbbf24" }}>Changed {fmtDate(bank.changedAt)}{bank.updatedBy ? ` by ${bank.updatedBy}` : ""}.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs sm:col-span-2" style={muted}>Name on the account<input className={inp} style={inpStyle} value={form.accountName} onChange={e => setForm({ ...form, accountName: e.target.value })} autoComplete="off" /></label>
        <label className="text-xs" style={muted}>Sort code<input className={inp} style={inpStyle} value={form.sortCode} onChange={e => setForm({ ...form, sortCode: e.target.value })} placeholder="12-34-56" inputMode="numeric" autoComplete="off" /></label>
        <label className="text-xs" style={muted}>Account number<input className={inp} style={inpStyle} value={form.accountNumber} onChange={e => setForm({ ...form, accountNumber: e.target.value })} placeholder="8 numbers" inputMode="numeric" autoComplete="off" /></label>
        <label className="text-xs" style={muted}>They are<select className={inp} style={inpStyle} value={form.receiverType} onChange={e => setForm({ ...form, receiverType: e.target.value })}>
          <option value="BUSINESS">A business</option><option value="PERSON">A person (e.g. a sole trader)</option>
        </select></label>
      </div>
      {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={save} className={btn} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>Save bank details</button>
        <button type="button" onClick={onClose} className={btn} style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
        {bank && <button type="button" onClick={remove} className={btn} style={{ borderColor: "#f87171", color: "#f87171" }}>Remove</button>}
        {!!history.length && <button type="button" onClick={() => setShowLog(v => !v)} className="ml-auto text-xs text-blue-400">{showLog ? "Hide" : "Show"} changes ({history.length})</button>}
      </div>
      {showLog && (
        <ul className="text-xs space-y-0.5" style={muted}>
          {history.map((h, i) => <li key={i}>{fmtDate(h.at)} · {h.by ?? "Someone"} {h.what} {h.before ? `${h.before} → ` : ""}{h.after ?? ""}</li>)}
          {looks.length > 0 && <li className="pt-1">Looked at: {looks.map(l => `${fmtDate(l.at)} ${l.by ?? "Someone"}${l.what === "exported" ? ` (${l.detail ?? "Wise file"})` : ""}`).join(" · ")}</li>}
        </ul>
      )}
    </div>
  );
}
