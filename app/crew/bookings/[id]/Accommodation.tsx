"use client";

// Crew booking accommodation, like TeamTrack (8 Dec 2026, Toby). Hotels on the booking, each picked
// from the shared Hotels directory or added new (saved there too): name, phone, address, postcode, van
// parking, breakfast, notes and who pays. Under each, the people staying: who, check in, check out,
// booking ref and an optional £ a night. Copy a row and paste its dates and ref into another. Each
// person sees their own stay in the crew app and in the messages we send them (no rates).
import { useCallback, useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { PAID_BY, accommodationTotals, nights, stayCost } from "@/lib/crewStayCore";
import GoogleHotelSearch, { AddHotelButtons } from "@/components/GoogleHotelSearch";
import type { PlaceHotel } from "@/lib/googlePlacesCore";
import { londonToday } from "@/lib/today";

type Stay = { id?: number; pickId: number | ""; checkIn: string; checkOut: string; bookingRef: string | null; ratePerNight: number | null };
type HotelFields = { name: string; phone: string | null; address: string | null; city: string | null; postcode: string | null };
type Block = { id: number; hotelId: number | null; breakfast: boolean; vanParking: boolean; notes: string | null; paidBy: string | null; hotel: HotelFields; inDirectory: boolean; stays: Stay[] };
type Person = { pickId: number; name: string; role: string; hotel: string };
type Data = { blocks: Block[]; people: Person[]; hotels: { id: number; name: string; city: string | null; postcode: string | null }[]; firstDay: string | null; lastDay: string | null; canEdit: boolean };
type Clip = Pick<Stay, "checkIn" | "checkOut" | "bookingRef" | "ratePerNight">;

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const inp = "w-full min-w-0 rounded px-2 py-1.5 text-sm text-white border";
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const mapLink = (h: HotelFields) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([h.name, h.postcode || h.city].filter(Boolean).join(", "))}`;

function HotelBlock({ b, d, planId, clip, setClip, onSaved, edit }: { b: Block; d: Data; planId: number; clip: Clip | null; setClip: (c: Clip) => void; onSaved: (d: Data) => void; edit: boolean }) {
  const [f, setF] = useState(b);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // New data from the Hub: take it, unless there are unsaved edits here (another hotel was saved)
  const [prev, setPrev] = useState(b);
  const [saved, setSaved] = useState(false);
  if (prev !== b) { setPrev(b); if (!dirty || saved) { setF(b); setDirty(false); setSaved(false); } }
  const set = (patch: Partial<Block>) => { setF(x => ({ ...x, ...patch })); setDirty(true); };
  const setHotel = (patch: Partial<HotelFields>) => set({ hotel: { ...f.hotel, ...patch } });
  const setStay = (i: number, patch: Partial<Stay>) => set({ stays: f.stays.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const first = d.firstDay ?? londonToday();
  const last = d.lastDay && d.lastDay > first ? d.lastDay : plusDays(first, 1);
  const addRow = (pickId: number | "" = "") => set({ stays: [...f.stays, { pickId, checkIn: first, checkOut: last, bookingRef: null, ratePerNight: null }] });
  const staying = new Set(f.stays.map(s => s.pickId));
  const notYet = d.people.filter(p => !staying.has(p.pickId) && p.hotel === "booked");

  async function save() {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/crew/plans/${planId}/accommodation/${b.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hotel: f.hotel, breakfast: f.breakfast, vanParking: f.vanParking, notes: f.notes, paidBy: f.paidBy, stays: f.stays }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't save"); else { setSaved(true); onSaved(j); }
    } catch { setErr("Couldn't reach the Hub"); } finally { setBusy(false); }
  }
  async function remove() {
    if (!(await confirmDialog(`Remove ${f.hotel.name} from this booking? Its ${f.stays.length} ${f.stays.length === 1 ? "stay goes" : "stays go"} too; the hotel stays in the Hotels directory.`, { confirmLabel: "Remove hotel", danger: true }))) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/crew/plans/${planId}/accommodation/${b.id}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't delete"); else onSaved(j);
    } catch { setErr("Couldn't reach the Hub"); } finally { setBusy(false); }
  }

  const label = "block text-xs space-y-1";
  const cost = f.stays.reduce((n, s) => n + (s.pickId !== "" && s.checkIn && s.checkOut && s.checkOut > s.checkIn ? stayCost({ checkIn: s.checkIn, checkOut: s.checkOut, ratePerNight: s.ratePerNight }) ?? 0 : 0), 0);
  return (
    <div className="rounded border p-3 space-y-3" style={{ borderColor: "var(--psg-card-border)" }} aria-label={`Hotel: ${f.hotel.name}`}>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-2 min-w-0">
          <label className={label} style={muted}>Hotel <a href={mapLink(f.hotel)} target="_blank" rel="noreferrer" className="ml-1 underline text-sky-300">Map</a>
            <input value={f.hotel.name} disabled={!edit} maxLength={120} onChange={e => setHotel({ name: e.target.value })} className={inp} style={field} />
          </label>
          <label className={label} style={muted}>Phone
            <input value={f.hotel.phone ?? ""} disabled={!edit} maxLength={40} onChange={e => setHotel({ phone: e.target.value })} className={inp} style={field} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={label} style={muted}>Van parking
              <select value={f.vanParking ? "yes" : "no"} disabled={!edit} onChange={e => set({ vanParking: e.target.value === "yes" })} className={inp} style={field}><option value="no">No</option><option value="yes">Yes</option></select>
            </label>
            <label className={label} style={muted}>Breakfast
              <select value={f.breakfast ? "yes" : "no"} disabled={!edit} onChange={e => set({ breakfast: e.target.value === "yes" })} className={inp} style={field}><option value="no">No</option><option value="yes">Yes</option></select>
            </label>
          </div>
        </div>
        <div className="space-y-2 min-w-0">
          <label className={label} style={muted}>Address
            <textarea value={f.hotel.address ?? ""} disabled={!edit} maxLength={400} rows={3} onChange={e => setHotel({ address: e.target.value })} className={inp} style={field} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={label} style={muted}>Town or city
              <input value={f.hotel.city ?? ""} disabled={!edit} maxLength={80} onChange={e => setHotel({ city: e.target.value })} className={inp} style={field} />
            </label>
            <label className={label} style={muted}>Postcode
              <input value={f.hotel.postcode ?? ""} disabled={!edit} maxLength={12} onChange={e => setHotel({ postcode: e.target.value })} className={inp} style={field} />
            </label>
          </div>
        </div>
        <div className="space-y-2 min-w-0">
          <label className={label} style={muted}>Notes (the people staying see these)
            <textarea value={f.notes ?? ""} disabled={!edit} maxLength={2000} rows={3} onChange={e => set({ notes: e.target.value })} className={inp} style={field} />
          </label>
          <label className={label} style={muted}>Who pays
            <select value={f.paidBy ?? ""} disabled={!edit} onChange={e => set({ paidBy: e.target.value || null })} className={inp} style={field}>
              <option value="">Not said</option>
              {Object.entries(PAID_BY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-semibold text-white">Staying here</div>
        {f.stays.length === 0 && <p className="text-xs m-0" style={muted}>Nobody yet.</p>}
        {f.stays.map((s, i) => {
          const n = s.checkIn && s.checkOut ? nights(s.checkIn, s.checkOut) : 0;
          return (
            <div key={i} className="grid gap-2 items-end grid-cols-2 sm:grid-cols-[minmax(10rem,2fr)_1fr_1fr_1fr_6rem_auto]">
              <label className={`${label} col-span-2 sm:col-span-1`} style={muted}>Person
                <select value={s.pickId} disabled={!edit} onChange={e => setStay(i, { pickId: e.target.value ? Number(e.target.value) : "" })} className={inp} style={field}>
                  <option value="">Pick someone</option>
                  {d.people.map(p => <option key={p.pickId} value={p.pickId}>{p.name} · {p.role}</option>)}
                </select>
              </label>
              <label className={label} style={muted}>Check in
                <input type="date" value={s.checkIn} disabled={!edit} onChange={e => setStay(i, { checkIn: e.target.value })} className={inp} style={field} />
              </label>
              <label className={label} style={muted}>Check out{n > 0 && <span> · {n} night{n === 1 ? "" : "s"}</span>}
                <input type="date" value={s.checkOut} disabled={!edit} onChange={e => setStay(i, { checkOut: e.target.value })} className={inp} style={field} />
              </label>
              <label className={label} style={muted}>Booking ref
                <input value={s.bookingRef ?? ""} disabled={!edit} maxLength={60} onChange={e => setStay(i, { bookingRef: e.target.value || null })} className={inp} style={field} />
              </label>
              <label className={label} style={muted}>£ a night
                <input type="number" min={0} step="0.01" value={s.ratePerNight ?? ""} disabled={!edit} onChange={e => setStay(i, { ratePerNight: e.target.value === "" ? null : Number(e.target.value) })} className={inp} style={field} />
              </label>
              {edit && (
                <div className="flex gap-1 col-span-2 sm:col-span-1">
                  <button type="button" onClick={() => setClip({ checkIn: s.checkIn, checkOut: s.checkOut, bookingRef: s.bookingRef, ratePerNight: s.ratePerNight })} className="rounded bg-amber-600 hover:bg-amber-500 px-2 py-1.5 text-xs font-semibold text-white" title="Copy this row's dates, ref and rate">Copy</button>
                  <button type="button" disabled={!clip} onClick={() => clip && setStay(i, clip)} className="rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 px-2 py-1.5 text-xs font-semibold text-white" title="Paste the copied dates, ref and rate">Paste</button>
                  <button type="button" onClick={() => set({ stays: f.stays.filter((_, j) => j !== i) })} className="rounded bg-red-700 hover:bg-red-600 px-2 py-1.5 text-xs font-semibold text-white" aria-label="Remove this person">✕</button>
                </div>
              )}
            </div>
          );
        })}
        {edit && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => addRow()} className="rounded bg-emerald-700 hover:bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white">+ Add person</button>
            {notYet.length > 0 && <button type="button" onClick={() => set({ stays: [...f.stays, ...notYet.map(p => ({ pickId: p.pickId, checkIn: first, checkOut: last, bookingRef: null, ratePerNight: null }))] })} className="rounded border px-3 py-1.5 text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>+ Add the {notYet.length} with &quot;Hotel booked by us&quot;</button>}
          </div>
        )}
      </div>

      {err && <p role="alert" className="text-sm text-red-300 m-0">{err}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {edit && <button type="button" disabled={busy || !dirty} onClick={save} className="rounded bg-blue-700 hover:bg-blue-600 disabled:opacity-40 px-3 py-1.5 text-sm font-semibold text-white">{busy ? "Saving…" : dirty ? "Save hotel" : "Saved"}</button>}
        {cost > 0 && <span className="text-xs" style={muted}>{gbp(cost)}{f.paidBy ? ` · ${PAID_BY[f.paidBy as keyof typeof PAID_BY]}` : ""}</span>}
        {edit && <button type="button" disabled={busy} onClick={remove} className="ml-auto text-xs underline text-red-300">Remove hotel</button>}
      </div>
    </div>
  );
}

export default function Accommodation({ planId }: { planId: number }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState("");
  const [newName, setNewName] = useState("");
  const [mode, setMode] = useState<"google" | "manual" | null>(null); // the pin + (Google) or the plain + (by hand)
  const [busy, setBusy] = useState(false);
  const [clip, setClip] = useState<Clip | null>(null);
  const load = useCallback(() => {
    fetch(`/api/crew/plans/${planId}/accommodation`).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load the accommodation"); }).catch(() => setErr("Couldn't reach the Hub"));
  }, [planId]);
  useEffect(load, [load]);

  async function add(body: object) {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/crew/plans/${planId}/accommodation`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't add"); else { setD(j); setPick(""); setNewName(""); setMode(null); }
    } catch { setErr("Couldn't reach the Hub"); } finally { setBusy(false); }
  }
  const fromGoogle = (h: PlaceHotel) => add({ hotel: h });

  if (!d) return err ? <p role="alert" className="text-sm text-red-300">{err}</p> : null;
  const t = accommodationTotals(d.blocks);
  return (
    <section id="accommodation" aria-label="Accommodation" className="rounded-lg border p-4 space-y-3 min-w-0" style={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-white font-semibold m-0">Accommodation</h2>
        <p className="text-xs m-0" style={muted}>
          {d.blocks.length === 0 ? "No hotels yet" : `${t.nights} room-night${t.nights === 1 ? "" : "s"}`}
          {t.us > 0 && ` · we pay ${gbp(t.us)}`}{t.client > 0 && ` · client pays ${gbp(t.client)}`}{t.unsaid > 0 && ` · ${gbp(t.unsaid)} not said who pays`}
        </p>
      </div>
      {err && <p role="alert" className="text-sm text-red-300 m-0">{err}</p>}
      {d.blocks.map(b => <HotelBlock key={b.id} b={b} d={d} planId={planId} clip={clip} setClip={setClip} onSaved={setD} edit={d.canEdit} />)}
      {d.canEdit && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            <label className="block text-xs space-y-1 min-w-[14rem] flex-1 max-w-md" style={muted}>Add a hotel
              <select value={pick} onChange={e => { setPick(e.target.value); setMode(null); }} className={inp} style={field}>
                <option value="">Pick from the Hotels directory</option>
                {d.hotels.map(h => <option key={h.id} value={h.id}>{h.name}{h.city || h.postcode ? ` (${[h.city, h.postcode].filter(Boolean).join(", ")})` : ""}</option>)}
              </select>
            </label>
            <button type="button" disabled={busy || !pick} onClick={() => add({ hotelId: Number(pick) })} className="rounded bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 px-3 py-1.5 text-sm font-semibold text-white">Add accommodation</button>
            <AddHotelButtons active={mode} disabled={busy} onGoogle={() => { setMode(m => (m === "google" ? null : "google")); setPick(""); }} onManual={() => { setMode(m => (m === "manual" ? null : "manual")); setPick(""); }} />
          </div>
          {mode === "google" && <GoogleHotelSearch busy={busy} onPick={fromGoogle} onClose={() => setMode(null)} />}
          {mode === "manual" && (
            <form onSubmit={e => { e.preventDefault(); if (newName.trim()) add({ hotel: { name: newName } }); }} className="flex flex-wrap items-end gap-2">
              <label className="block text-xs space-y-1 min-w-[12rem] flex-1 max-w-sm" style={muted}>New hotel&apos;s name<input autoFocus value={newName} maxLength={120} onChange={e => setNewName(e.target.value)} className={inp} style={field} /></label>
              <button type="submit" disabled={busy || !newName.trim()} className="rounded bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 px-3 py-1.5 text-sm font-semibold text-white">Add accommodation</button>
            </form>
          )}
        </div>
      )}
      <p className="text-xs m-0" style={muted}>Hotels are saved to the Hotels directory, so they&apos;re there next time. Each person sees their own hotel, dates, booking ref, breakfast and van parking in the crew app and in the messages we send; never the rate.</p>
    </section>
  );
}
