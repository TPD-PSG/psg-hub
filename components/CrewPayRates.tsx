"use client";

// Standard crew pay by position (crew booking, 5 Dec 2026), on the crew directory. What PSG pays
// someone booked via PSG, a day: separate from the coster rate the producer is charged. PSG staff
// see it; admins and staff who can edit production settings change it. Hidden from everyone else.
import { useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";

type Rate = { key: string; position: string; dayRate: string; notes: string };
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
// Phones: position + rate, then notes + Remove underneath. Wider: one line each.
const COLS = "grid-cols-[minmax(0,1fr)_90px] sm:grid-cols-[minmax(0,2fr)_110px_minmax(0,2fr)_60px]";
let seq = 0;
const row = (r?: { position: string; dayRate: number; notes: string | null }): Rate => ({ key: `r${seq++}`, position: r?.position ?? "", dayRate: r ? String(r.dayRate) : "", notes: r?.notes ?? "" });

export default function CrewPayRates() {
  const [rates, setRates] = useState<Rate[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/crew-pay-rates").then(r => (r.ok ? r.json() : null)).then(d => {
      if (!d) return;
      setRates(d.rates.map(row));
      setCanEdit(!!d.canEdit);
    }).catch(() => {});
  }, []);

  if (!rates) return null; // not PSG staff, or it didn't load
  const set = (key: string, patch: Partial<Rate>) => { setRates(rs => rs!.map(r => (r.key === key ? { ...r, ...patch } : r))); setDirty(true); };

  async function save() {
    setBusy(true);
    // finally: the busy flag always resets, even if the network drops
    let r: Response;
    try { r = await fetch("/api/crew-pay-rates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rates: rates!.map(({ position, dayRate, notes }) => ({ position, dayRate, notes })) }) }); }
    catch { alertDialog("Couldn't reach the Hub. Check your connection and try again."); return; }
    finally { setBusy(false); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(d.error ?? "That didn't save"); return; }
    setRates(d.rates.map(row));
    setDirty(false);
  }

  return (
    <section className="rounded-lg border p-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }} aria-label="Standard pay rates">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="text-sm font-semibold text-white">
          {open ? "▾" : "▸"} Standard pay rates <span className="font-normal" style={muted}>· {rates.length} {rates.length === 1 ? "position" : "positions"} · PSG staff only</span>
        </button>
        {open && canEdit && <button type="button" onClick={save} disabled={!dirty || busy} className="text-white px-3 py-1.5 rounded text-xs font-semibold" style={{ backgroundColor: "var(--psg-blue)", opacity: dirty ? 1 : 0.5 }}>{busy ? "Saving…" : dirty ? "Save" : "Saved"}</button>}
      </div>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-xs m-0" style={muted}>What PSG pays someone booked via PSG, a day. It fills in their day rate when you book them, matched to their role by name. It&apos;s separate from what a staffing coster charges the producer, and is never shown to producers, clients or freelancers.{canEdit ? "" : " Admins, and staff who can edit production settings, change it."}</p>
          {rates.length === 0 && !canEdit && <p className="text-sm m-0" style={muted}>No pay rates yet.</p>}
          {rates.length > 0 && (
            <div className={`hidden sm:grid gap-2 text-xs font-semibold ${COLS}`} style={muted}>
              <span>Position</span><span>Day rate</span><span>Notes</span><span />
            </div>
          )}
          {rates.map(r => (
            <div key={r.key} className={`grid gap-2 items-center pb-2 sm:pb-0 border-b sm:border-0 ${COLS}`} style={{ borderColor: "var(--psg-card-border)" }}>
              <input aria-label="Position" value={r.position} disabled={!canEdit} maxLength={80} onChange={e => set(r.key, { position: e.target.value })} placeholder="e.g. Production Carpenter" className="rounded px-2 py-1.5 text-sm text-white border" style={field} />
              <input aria-label={`Day rate for ${r.position || "this position"}`} value={r.dayRate} disabled={!canEdit} inputMode="decimal" onChange={e => set(r.key, { dayRate: e.target.value })} placeholder="£" className="rounded px-2 py-1.5 text-sm text-white border" style={field} />
              <input aria-label={`Notes for ${r.position || "this position"}`} value={r.notes} disabled={!canEdit} maxLength={300} onChange={e => set(r.key, { notes: e.target.value })} placeholder="e.g. 10-hour day" className="rounded px-2 py-1.5 text-sm text-white border" style={field} />
              {canEdit ? <button type="button" onClick={() => { setRates(rs => rs!.filter(x => x.key !== r.key)); setDirty(true); }} className="text-xs text-red-400 hover:text-red-300">Remove</button> : <span />}
            </div>
          ))}
          {canEdit && <button type="button" onClick={() => { setRates(rs => [...rs!, row()]); setDirty(true); }} className="text-xs font-semibold" style={{ color: "#93c5fd" }}>+ Position</button>}
        </div>
      )}
    </section>
  );
}
