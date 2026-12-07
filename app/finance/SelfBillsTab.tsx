"use client";
// Replacing TeamTrack, stage 4b part 3 (7 Dec 2026): Finance › Crew self-bills. Pick a crew pay day and
// see everyone's self-bill (confirmed days up to the cut-off, approved expenses), with anything
// stopping it (no agreement, no bank details, no rate); make them, and they're approved purchase
// invoices ready for a payment run. Each one made can be opened as its PDF.
import { useCallback, useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { confirmDialog } from "@/components/Dialogs";
import type { SelfBillDoc } from "@/lib/selfBillCore";

type PayDay = { friday: string; payDay: string; moved: boolean; shiftsFrom: string; shiftsTo: string };
type Line = { description: string; quantity: number; unitPrice: number; vatRate: number };
type Bill = { entityId: number | null; company: string; lines: Line[]; net: number; vat: number; total: number; days: number; expenses: number; noRate: { date: string; job: string; role: string }[] };
type Person = { crewId: number; name: string; agreement: string; canBill: boolean; bank: boolean; problems: string[]; bills: Bill[]; total: number };
type Made = { id: number; reference: string; name: string; company: string | null; total: number; status: string; onRun: boolean };
type Data = { payDays: PayDay[]; entities: { id: number; name: string }[]; entityId: number | null; payDay: PayDay; people: Person[]; waitingDays: number; total: number; made: Made[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "rounded px-2.5 py-1.5 text-sm text-white border";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium border disabled:opacity-50";

export default function SelfBillsTab({ onChanged }: { onChanged?: () => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [payDay, setPayDay] = useState("");
  const [entityId, setEntityId] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback((pd: string, ent: number | null) => {
    const q = new URLSearchParams();
    if (pd) q.set("payDay", pd);
    if (ent) q.set("entityId", String(ent));
    fetch(`/api/finance/self-bills?${q}`).then(async r => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? "Couldn't load the self-bills"); return; }
      setErr(""); setNote(""); setD(j); setPayDay(j.payDay.payDay); setEntityId(j.entityId);
    }).catch(() => setErr("Couldn't reach the Hub"));
  }, []);
  useEffect(() => { load("", null); }, [load]);

  async function make() {
    if (!d) return;
    const ready = d.people.filter(p => p.canBill && p.total > 0);
    if (!ready.length) return;
    if (!(await confirmDialog(`Make ${ready.length} self-bill${ready.length === 1 ? "" : "s"} for ${fmtMoney(d.total)}, paid ${fmtDate(payDay)}? They'll be approved purchase invoices, ready for a payment run, and each person is told.`))) return;
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/finance/self-bills", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payDay, entityId }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't work");
      else { const { madeNow, madeTotal, ...rest } = j; setD(prev => (prev ? { ...prev, ...rest } : prev)); setNote(madeNow?.length ? `Made ${madeNow.length} self-bill${madeNow.length === 1 ? "" : "s"} for ${fmtMoney(madeTotal)}. Add them to a payment run under Payment runs.` : "Nothing new to make."); onChanged?.(); }
    } catch { setErr("Couldn't reach the Hub"); }
    finally { setBusy(false); }
  }

  async function pdf(id: number) {
    const r = await fetch(`/api/finance/self-bills/${id}`);
    if (!r.ok) { setErr("Couldn't open that self-bill"); return; }
    const doc = (await r.json()) as SelfBillDoc;
    const { downloadSelfBill } = await import("@/lib/selfBillPdf");
    downloadSelfBill(doc);
  }

  if (!d) return err ? <p role="alert" className="text-sm text-red-400">{err}</p> : <p className="text-sm" style={muted}>Loading…</p>;
  const ready = d.people.filter(p => p.canBill && p.total > 0), held = d.people.filter(p => !p.canBill);
  return (
    <div className="space-y-4">
      <p className="text-sm max-w-3xl" style={muted}>
        Crew are paid on the 1st and 3rd Friday for every day worked up to the cut-off, once the PM has confirmed their times. Making the self-bills turns each person&apos;s pay into an approved purchase invoice from them, so it goes on the next payment run and Wise file as usual.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs space-y-1" style={muted}><span className="block">Pay day</span>
          <select aria-label="Pay day" value={payDay} onChange={e => load(e.target.value, entityId)} className={inp} style={inpStyle}>
            {d.payDays.map(p => <option key={p.payDay} value={p.payDay}>{fmtDate(p.payDay)}{p.moved ? " (moved for a bank holiday)" : ""}</option>)}
          </select>
        </label>
        <label className="text-xs space-y-1" style={muted}><span className="block">Work with no company on its booking is paid by</span>
          <select aria-label="Paying company" value={entityId ?? ""} onChange={e => load(payDay, Number(e.target.value) || null)} className={inp} style={inpStyle}>
            {d.entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        <p className="text-xs pb-2" style={muted}>Days worked {fmtDate(d.payDay.shiftsFrom)} – {fmtDate(d.payDay.shiftsTo)} (and anything earlier not yet paid)</p>
      </div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {note && <p role="status" className="text-sm text-emerald-300">{note}</p>}
      {d.waitingDays > 0 && <p className="text-sm text-yellow-300">{d.waitingDays} worked day{d.waitingDays === 1 ? "" : "s"} up to the cut-off still need the PM to confirm the times. They&apos;ll go on the next run.</p>}

      <section className="rounded-lg border" style={card} aria-label="To make">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h3 className="text-white font-semibold m-0">To pay {fmtDate(payDay)}</h3>
          <div className="flex items-center gap-3">
            <span className="text-sm text-white">{ready.length} {ready.length === 1 ? "person" : "people"} · {fmtMoney(d.total)}</span>
            <button type="button" disabled={busy || !ready.length} onClick={make} className={btn} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>{busy ? "Making…" : "Make the self-bills"}</button>
          </div>
        </div>
        {!d.people.length ? <p className="px-4 pb-4 text-sm m-0" style={muted}>Nothing to pay on this pay day yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wider" style={muted}>
                <th className="px-4 py-2">Crew</th><th className="px-4 py-2">Paid by</th><th className="px-4 py-2 text-right">Days</th><th className="px-4 py-2 text-right">Expenses</th><th className="px-4 py-2 text-right">Total</th><th className="px-4 py-2">Ready?</th>
              </tr></thead>
              <tbody>
                {[...ready, ...held, ...d.people.filter(p => p.canBill && p.total <= 0)].map(p => (
                  <PersonRows key={p.crewId} p={p} open={open === p.crewId} onToggle={() => setOpen(open === p.crewId ? null : p.crewId)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {d.made.length > 0 && (
        <section className="rounded-lg border" style={card} aria-label="Made">
          <h3 className="text-white font-semibold m-0 px-4 py-3">Made for {fmtDate(payDay)}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wider" style={muted}><th className="px-4 py-2">Self-bill</th><th className="px-4 py-2">Crew</th><th className="px-4 py-2">Paid by</th><th className="px-4 py-2 text-right">Total</th><th className="px-4 py-2">Payment</th><th className="px-4 py-2"></th></tr></thead>
              <tbody>
                {d.made.map(m => (
                  <tr key={m.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="px-4 py-2 text-white">{m.reference}</td>
                    <td className="px-4 py-2 text-white">{m.name}</td>
                    <td className="px-4 py-2" style={muted}>{m.company ?? "–"}</td>
                    <td className="px-4 py-2 text-right text-white">{fmtMoney(m.total)}</td>
                    <td className="px-4 py-2" style={muted}>{m.status === "paid" ? "Paid" : m.onRun ? "On a payment run" : "Waiting for a payment run"}</td>
                    <td className="px-4 py-2 text-right"><button type="button" onClick={() => pdf(m.id)} className="text-sky-300 hover:underline">PDF</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function PersonRows({ p, open, onToggle }: { p: Person; open: boolean; onToggle: () => void }) {
  const days = p.bills.reduce((s, b) => s + b.days, 0), exps = p.bills.reduce((s, b) => s + b.expenses, 0);
  const noRate = p.bills.flatMap(b => b.noRate);
  return (
    <>
      <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
        <td className="px-4 py-2"><button type="button" aria-expanded={open} onClick={onToggle} className="text-white hover:underline text-left">{open ? "▾" : "▸"} {p.name}</button></td>
        <td className="px-4 py-2" style={muted}>{p.bills.map(b => b.company).join(", ") || "–"}</td>
        <td className="px-4 py-2 text-right text-white">{days}</td>
        <td className="px-4 py-2 text-right text-white">{exps}</td>
        <td className="px-4 py-2 text-right text-white">{fmtMoney(p.total)}</td>
        <td className="px-4 py-2">
          {p.canBill && !noRate.length ? <span className="text-xs px-2 py-0.5 rounded bg-emerald-900/60 text-emerald-200">Ready</span>
            : p.canBill ? <span className="text-xs px-2 py-0.5 rounded bg-yellow-900/50 text-yellow-300">Ready (some days held)</span>
            : <span className="text-xs px-2 py-0.5 rounded bg-red-900/40 text-red-300">Held</span>}
          {p.problems.map(x => <span key={x} className="block text-xs text-red-300 mt-0.5">{x}</span>)}
          {noRate.length > 0 && <span className="block text-xs text-yellow-300 mt-0.5">{noRate.length} day{noRate.length === 1 ? "" : "s"} with no hourly rate</span>}
        </td>
      </tr>
      {open && (
        <tr><td colSpan={6} className="px-4 pb-3">
          {p.bills.map(b => (
            <div key={String(b.entityId)} className="mt-1 rounded border p-3 text-xs space-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
              <p className="text-white font-semibold m-0">{b.company}: {fmtMoney(b.total)}{b.vat > 0 ? ` (incl. VAT ${fmtMoney(b.vat)})` : ""}</p>
              {b.lines.map((l, i) => <p key={i} className="m-0 flex justify-between gap-3" style={muted}><span>{l.description}</span><span className="text-white shrink-0">{fmtMoney(l.quantity * l.unitPrice)}</span></p>)}
              {b.noRate.map((n, i) => <p key={`n${i}`} className="m-0 text-yellow-300">{fmtDate(n.date)} · {n.job} · {n.role}: no hourly rate, held back (add one under Rates and IR35)</p>)}
            </div>
          ))}
        </td></tr>
      )}
    </>
  );
}
