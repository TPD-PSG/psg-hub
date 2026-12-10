"use client";

// Replacing TeamTrack, stage 4a (7 Dec 2026): on a crew profile, the person's own rates (they come
// before the role's rate on the card) and, for freelancers, their IR35 status with the factors behind
// it. PSG staff only: it hides itself for anyone else. Admins and staff who can edit production
// settings change them.
import { useEffect, useState } from "react";
import Link from "next/link";
import { fmtDate } from "@/lib/format";
import { IR35_FACTORS, IR35_STATUS, type Ir35Answers } from "@/lib/crewPayCardCore";
import { londonToday } from "@/lib/today";

type Own = { id: number; position: string | null; dayRate: number; halfDayRate: number | null; hourRate: number | null; notes: string | null; setBy: string | null; updatedAt: string };
type Ir35 = { status: string | null; reviewedAt: string | null; reviewDue: string | null; state: "needs" | "due" | "current"; stateLabel: string; factors: Ir35Answers; notes: string | null; by: string | null };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const inp = "w-full min-w-0 rounded px-2 py-1.5 text-sm text-white border";
const gbp = (n: number | null) => (n == null ? "—" : `£${n % 1 ? n.toFixed(2) : n}`);
const PILL = { current: "bg-green-900/50 text-green-300", due: "bg-yellow-900/50 text-yellow-300", needs: "bg-red-900/50 text-red-300" } as const;
const today = () => londonToday();

type Edit = { key: string; position: string; dayRate: string; halfDayRate: string; hourRate: string; notes: string };
let seq = 0;
const toEdit = (r?: Own): Edit => ({ key: `o${seq++}`, position: r?.position ?? "", dayRate: r && r.dayRate ? String(r.dayRate) : "", halfDayRate: r?.halfDayRate == null ? "" : String(r.halfDayRate), hourRate: r?.hourRate == null ? "" : String(r.hourRate), notes: r?.notes ?? "" });

function OwnRates({ crewId, roles, initial, canEdit, hourly }: { crewId: number; roles: string[]; initial: Own[]; canEdit: boolean; hourly: boolean }) {
  const [rates, setRates] = useState<Own[]>(initial);
  const [rows, setRows] = useState<Edit[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (key: string, patch: Partial<Edit>) => setRows(rs => rs!.map(r => (r.key === key ? { ...r, ...patch } : r)));

  async function save() {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/crew-pay-rates/people/${crewId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rates: rows!.map(r => ({ ...r, key: undefined })) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't save."); return; }
      setRates(d.rates); setRows(null);
    } catch { setError("Couldn't reach the Hub. Try again."); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-semibold text-white m-0">Own rates</h3>
        {canEdit && !rows && <button onClick={() => setRows(rates.length ? rates.map(toEdit) : [toEdit()])} className="text-sm text-blue-400 hover:text-blue-300">{rates.length ? "Change" : "+ Own rate"}</button>}
      </div>
      {!rows && (rates.length === 0
        ? <p className="text-sm m-0" style={muted}>Paid at the role&apos;s rate on the <Link href="/crew/rates" className="text-blue-400 hover:text-blue-300">rate card</Link>.</p>
        : <ul className="text-sm m-0 p-0 list-none space-y-1">{rates.map(r => (
          <li key={r.id}><span className="text-white">{r.position ?? "Any role"}</span> <span style={muted}>· {hourly ? (r.hourRate != null ? `${gbp(r.hourRate)} an hour` : "no hourly rate") : `${gbp(r.dayRate)} a day · ${r.halfDayRate == null ? "half day at half" : `${gbp(r.halfDayRate)} half day`}`}{r.notes ? ` · ${r.notes}` : ""}{r.setBy ? ` · set by ${r.setBy}` : ""}</span></li>
        ))}</ul>)}
      {rows && (
        <div className="space-y-2">
          {rows.map(r => (
            <div key={r.key} className="grid grid-cols-2 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto] gap-2 items-end">
              <label className="block text-xs col-span-2 sm:col-span-1 min-w-0" style={muted}>Role (blank = any)
                <input value={r.position} list={`own-roles-${crewId}`} maxLength={80} onChange={e => set(r.key, { position: e.target.value })} className={inp} style={field} />
              </label>
              {hourly ? (<>
                <label className="block text-xs min-w-0" style={muted}>Hour £<input inputMode="decimal" value={r.hourRate} onChange={e => set(r.key, { hourRate: e.target.value })} className={inp} style={field} /></label>
                <span /><span />
              </>) : (<>
                <label className="block text-xs min-w-0" style={muted}>Day £ (to 12 hrs)<input inputMode="decimal" value={r.dayRate} onChange={e => set(r.key, { dayRate: e.target.value })} className={inp} style={field} /></label>
                <label className="block text-xs min-w-0" style={muted}>Half day £ (6 hrs or less)<input inputMode="decimal" value={r.halfDayRate} placeholder="half" onChange={e => set(r.key, { halfDayRate: e.target.value })} className={inp} style={field} /></label>
                <span />
              </>)}
              <button onClick={() => setRows(rs => rs!.filter(x => x.key !== r.key))} className="text-xs text-red-400 hover:text-red-300 pb-2 text-left">Remove</button>
              <input aria-label="Notes" value={r.notes} maxLength={300} placeholder="Notes, e.g. agreed for the tour" onChange={e => set(r.key, { notes: e.target.value })} className={`${inp} col-span-2 sm:col-span-5`} style={field} />
            </div>
          ))}
          <datalist id={`own-roles-${crewId}`}>{roles.map(x => <option key={x} value={x} />)}</datalist>
          <div className="flex gap-3 items-center flex-wrap">
            <button onClick={() => setRows(rs => [...rs!, toEdit()])} className="text-sm" style={{ color: "#93c5fd" }}>+ Another role</button>
            <button onClick={save} disabled={busy} className="text-white px-3 py-1.5 rounded text-sm disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save"}</button>
            <button onClick={() => { setRows(null); setError(""); }} className="text-sm" style={muted}>Cancel</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-300 m-0">{error}</p>}
    </div>
  );
}

function Ir35Panel({ crewId }: { crewId: number }) {
  const [v, setV] = useState<Ir35 | null | undefined>(undefined);
  const [canEdit, setCanEdit] = useState(false);
  const [form, setForm] = useState<{ status: string; reviewedAt: string; factors: Ir35Answers; notes: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/crew-pay-rates/ir35/${crewId}`).then(r => (r.ok ? r.json() : null)).then(d => { if (d) { setV(d.ir35); setCanEdit(d.canEdit); } }).catch(() => {});
  }, [crewId]);
  if (!v) return null; // not a freelancer, or not PSG staff

  async function save() {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/crew-pay-rates/ir35/${crewId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't save."); return; }
      setV(d.ir35); setForm(null);
    } catch { setError("Couldn't reach the Hub. Try again."); }
    finally { setBusy(false); }
  }

  return (
    <div id="ir35" className="space-y-2 border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-semibold text-white m-0">IR35 <span className={`ml-1 text-xs px-2 py-0.5 rounded font-normal ${PILL[v.state]}`}>{v.stateLabel}</span></h3>
        {canEdit && !form && <button onClick={() => setForm({ status: v.status ?? "outside", reviewedAt: today(), factors: { ...v.factors }, notes: v.notes ?? "" })} className="text-sm text-blue-400 hover:text-blue-300">{v.status ? "Review" : "Assess"}</button>}
      </div>
      {!form && (v.status ? (
        <div className="text-sm space-y-1">
          <p className="m-0 text-white">{IR35_STATUS[v.status as keyof typeof IR35_STATUS] ?? v.status} <span style={muted}>· assessed {fmtDate(v.reviewedAt)}{v.by ? ` by ${v.by}` : ""} · review by {fmtDate(v.reviewDue)}</span></p>
          <ul className="m-0 p-0 list-none text-xs space-y-0.5" style={muted}>{IR35_FACTORS.map(f => <li key={f.key}>{v.factors[f.key] === "yes" ? "✓" : v.factors[f.key] === "no" ? "✗" : "–"} {f.label}</li>)}</ul>
          {v.notes && <p className="m-0 text-xs whitespace-pre-wrap" style={muted}>{v.notes}</p>}
        </div>
      ) : <p className="text-sm m-0" style={muted}>Not assessed yet.</p>)}
      {form && (
        <div className="space-y-2 text-sm">
          <div className="flex gap-3 flex-wrap items-end">
            <label className="block text-xs" style={muted}>Status
              <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })} className={inp} style={field}>
                {Object.entries(IR35_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                <option value="">Not assessed</option>
              </select>
            </label>
            <label className="block text-xs" style={muted}>Assessed on<input type="date" max={today()} value={form.reviewedAt} onChange={e => setForm({ ...form, reviewedAt: e.target.value })} className={inp} style={field} /></label>
          </div>
          <fieldset className="space-y-1 border-0 p-0 m-0">
            <legend className="text-xs mb-1" style={muted}>The factors (for the accountant)</legend>
            {IR35_FACTORS.map(f => (
              <div key={f.key} className="flex items-center justify-between gap-3 flex-wrap">
                <span className="text-white text-sm">{f.label}</span>
                <span className="flex gap-3 text-xs" role="radiogroup" aria-label={f.label}>
                  {(["yes", "no", ""] as const).map(a => (
                    <label key={a || "blank"} className="flex items-center gap-1" style={muted}>
                      <input type="radio" name={`ir35-${crewId}-${f.key}`} checked={(form.factors[f.key] ?? "") === a} onChange={() => setForm({ ...form, factors: { ...form.factors, [f.key]: a || undefined } })} />{a === "yes" ? "Yes" : a === "no" ? "No" : "Not sure"}
                    </label>
                  ))}
                </span>
              </div>
            ))}
          </fieldset>
          <textarea value={form.notes} maxLength={1000} rows={2} placeholder="Notes, e.g. CEST result and where it's kept" onChange={e => setForm({ ...form, notes: e.target.value })} className={inp} style={field} />
          <div className="flex gap-3 items-center">
            <button onClick={save} disabled={busy} className="text-white px-3 py-1.5 rounded disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save"}</button>
            <button onClick={() => { setForm(null); setError(""); }} style={muted}>Cancel</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-300 m-0">{error}</p>}
    </div>
  );
}

/** Crew are paid by the hour, freelancers by the day (7 Dec 2026): their own rates follow. */
export default function CrewRatesPanel({ crewId, roles, workerType }: { crewId: number; roles: string[]; workerType?: string }) {
  const [own, setOwn] = useState<{ rates: Own[]; canEdit: boolean } | null>(null);
  useEffect(() => {
    fetch(`/api/crew-pay-rates/people/${crewId}`).then(r => (r.ok ? r.json() : null)).then(d => { if (d) setOwn(d); }).catch(() => {});
  }, [crewId]);
  if (!own) return null; // not PSG staff
  return (
    <section id="rates" aria-label="Rates and IR35" className="rounded-lg border p-4 space-y-3" style={card}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="font-semibold text-white m-0">Rates and IR35</h2>
        <span className="text-xs" style={muted}>PSG staff only</span>
      </div>
      <OwnRates crewId={crewId} roles={roles} initial={own.rates} canEdit={own.canEdit} hourly={workerType === "crew"} />
      <Ir35Panel crewId={crewId} />
    </section>
  );
}
