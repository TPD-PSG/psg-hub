"use client";
// Travel and stay on a hire (5 Dec 2026): hotels, travel, mileage, per diems and other expenses for the
// crew going out with the kit. Each is what it costs us (in the hire's margin, and flagged to Finance
// to pay); give a client price and it's charged on the hire too. The rooms the crew booked on the hire
// may still need are listed, each a click from a hotel booking. Rules in lib/hireCosts.
import { useCallback, useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import FinanceFlag, { type Flag } from "@/components/rentals/FinanceFlag";
import { api } from "@/components/rentals/shared";
import { gbp } from "@/components/rentals/format";
import { COST_KIND, COST_STATUS, COST_UNIT, MILE_RATE, nightsBetween, costTotal, type CostKind } from "@/lib/hireCosts";
import { btnLine, btnSolid, input, label as lbl, muted } from "@/lib/twsUi";

type Cost = { id: number; kind: CostKind; what: string | null; description: string; crewId: number | null; who: string | null; hotelId: number | null; sectionId: number | null;
  date: string | null; endDate: string | null; quantity: number; unitCost: number; unitPrice: number | null; supplierName: string | null; reference: string | null;
  status: keyof typeof COST_STATUS; notes: string | null; crew: { id: number; name: string } | null; hotel: { id: number; name: string; city: string | null } | null; financeFlag: Flag | null };
type Room = { crewId: number; name: string; role: string; checkIn: string; checkOut: string; nights: string[] };
type State = { costs: Cost[]; rooms: Room[]; people: { id: number; name: string }[]; total: number; toBook: number };
type Hotel = { id: number; name: string; city: string | null };
type Form = { id?: number; kind: CostKind; what: string; crewId: string; who: string; hotelId: string; sectionId: string; date: string; endDate: string; rooms: string;
  quantity: string; unitCost: string; unitPrice: string; supplierName: string; reference: string; status: string; notes: string };

const blank = (kind: CostKind = "hotel", date = ""): Form => ({ kind, what: "", crewId: "", who: "", hotelId: "", sectionId: "", date, endDate: "", rooms: "1", quantity: "1",
  unitCost: kind === "mileage" ? String(MILE_RATE) : "", unitPrice: "", supplierName: "", reference: "", status: "needed", notes: "" });
const s = (v: string | number | null | undefined) => (v == null ? "" : String(v));
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const accent = { color: "var(--tws-accent-ink)" } as const;

export default function HireCosts({ hireId, status, defaultDate, sections, onChange }: {
  hireId: number; status: string; defaultDate: string; sections: { id: number; name: string }[]; onChange: () => void;
}) {
  const [st, setSt] = useState<State | null>(null);
  const [hotels, setHotels] = useState<Hotel[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const r = await fetch(`/api/rentals/hires/${hireId}/costs`); if (r.ok) setSt(await r.json()); }, [hireId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the costs once the panel shows
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (form?.kind === "hotel" && hotels === null) fetch("/api/hotels").then(r => (r.ok ? r.json() : [])).then((h: Hotel[]) => setHotels(h.map(x => ({ id: x.id, name: x.name, city: x.city })))).catch(() => setHotels([]));
  }, [form?.kind, hotels]);

  const changed = (next: State | null) => { if (next) { setSt(next); onChange(); } };
  async function save() {
    if (!form) return;
    setBusy(true);
    try {
      const body = { kind: form.kind, what: form.what, crewId: form.crewId || null, who: form.crewId ? null : form.who, hotelId: form.kind === "hotel" ? form.hotelId || null : null,
        sectionId: form.sectionId || null, date: form.date || null, endDate: form.kind === "hotel" ? form.endDate || null : null,
        ...(form.kind === "hotel" ? { rooms: form.rooms || 1 } : { quantity: form.quantity }), unitCost: form.unitCost, unitPrice: form.unitPrice.trim() === "" ? null : form.unitPrice,
        supplierName: form.supplierName, reference: form.reference, status: form.status, notes: form.notes };
      const r = await api<State>(form.id ? `/api/rentals/costs/${form.id}` : `/api/rentals/hires/${hireId}/costs`, form.id ? "PATCH" : "POST", body);
      if (r) { setForm(null); changed(r); }
    } finally { setBusy(false); }
  }
  async function remove(c: Cost) {
    if (!(await confirmDialog(`Remove "${c.description}"?${c.unitPrice != null ? " Its charge to the client goes too." : ""}`, { confirmLabel: "Remove" }))) return;
    changed(await api<State>(`/api/rentals/costs/${c.id}`, "DELETE"));
  }
  async function setStatus(c: Cost, v: string) { changed(await api<State>(`/api/rentals/costs/${c.id}`, "PATCH", { status: v })); }
  const edit = (c: Cost) => {
    const rooms = c.kind === "hotel" && c.date && c.endDate ? Math.max(1, Math.round(c.quantity / Math.max(1, nightsBetween(c.date, c.endDate)))) : 1;
    setForm({ id: c.id, kind: c.kind, what: s(c.what), crewId: s(c.crewId), who: s(c.who), hotelId: s(c.hotelId), sectionId: s(c.sectionId), date: s(c.date), endDate: s(c.endDate), rooms: String(rooms),
      quantity: s(c.quantity), unitCost: s(c.unitCost), unitPrice: s(c.unitPrice), supplierName: s(c.supplierName), reference: s(c.reference), status: c.status, notes: s(c.notes) });
  };
  const bookRoom = (r: Room) => setForm({ ...blank("hotel"), crewId: String(r.crewId), date: r.checkIn, endDate: r.checkOut });

  if (!st) return null;
  const canFlag = !["quote", "cancelled"].includes(status);
  const nights = form?.kind === "hotel" && form.date && form.endDate ? nightsBetween(form.date, form.endDate) : 0;
  const qty = form ? (form.kind === "hotel" ? nights * (Number(form.rooms) || 0) : Number(form.quantity) || 0) : 0;
  const unit = form ? COST_UNIT[form.kind] : ["", ""];
  const sel = { ...input, width: "auto" } as const;

  return (
    <div className="flex flex-col gap-2" aria-label="Travel and stay">
      <span className="text-sm font-semibold">Travel and stay <span className="font-normal" style={muted}>
        · hotels, travel, mileage, per diems and expenses for the crew{st.costs.length ? ` · costs us ${gbp(st.total)}` : ""}{st.toBook ? ` · ${st.toBook} to book` : ""}</span></span>

      {st.costs.map(c => (
        <div key={c.id} className="flex gap-2 items-center flex-wrap text-sm">
          <span className="flex-1 min-w-[180px]">
            <strong>{c.description}</strong>
            {c.kind === "hotel" && c.date && c.endDate ? <span style={muted}> · {day(c.date)} to {day(c.endDate)}</span> : c.date ? <span style={muted}> · {day(c.date)}</span> : null}
            <span style={muted}> · costs us {gbp(costTotal(c))}{c.unitPrice != null ? ` · client charged ${gbp(Math.round(c.quantity * c.unitPrice * 100) / 100)}` : ""}{c.reference ? ` · ref ${c.reference}` : ""}</span>
          </span>
          <select aria-label="Booked or not" style={{ ...sel, padding: "4px 6px" }} value={c.status} onChange={e => setStatus(c, e.target.value)}>
            {Object.entries(COST_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          {canFlag && costTotal(c) > 0 && <FinanceFlag small hireId={hireId} flag={c.financeFlag} body={{ kind: "cost", costId: c.id }} label="Ready to pay" now={costTotal(c)} onChange={load} />}
          {c.financeFlag?.status !== "done" && <>
            <button type="button" className="text-xs font-semibold" style={accent} onClick={() => edit(c)}>Edit</button>
            <button type="button" className="text-xs font-semibold" style={{ color: "var(--tws-bad-ink)" }} onClick={() => remove(c)}>Remove</button>
          </>}
        </div>
      ))}

      {st.rooms.length > 0 && !form && (
        <div className="flex flex-col gap-1 p-3 text-sm" style={{ background: "var(--tws-tint)" }} aria-label="Rooms to book">
          <span className="font-semibold">Rooms the crew booked on this hire may need</span>
          {st.rooms.map((r, i) => (
            <div key={i} className="flex gap-2 items-center flex-wrap">
              <span className="flex-1 min-w-[180px]">{r.name} <span style={muted}>({r.role}) · {r.nights.length} night{r.nights.length === 1 ? "" : "s"}, in {day(r.checkIn)}, out {day(r.checkOut)}</span></span>
              <button type="button" className="text-xs font-semibold" style={accent} onClick={() => bookRoom(r)}>Book a room</button>
            </div>
          ))}
        </div>
      )}

      {form ? (
        <div role="group" className="flex flex-col gap-3 p-3" style={{ background: "var(--tws-tint)" }} aria-label={form.id ? "Change travel or stay" : "Add travel or stay"}>
          <div className="flex gap-2 items-end flex-wrap">
            <div><label style={lbl} htmlFor="hc-kind">What sort</label>
              <select id="hc-kind" style={sel} value={form.kind} disabled={!!form.id} onChange={e => { const k = e.target.value as CostKind; setForm({ ...blank(k, form.date), crewId: form.crewId, who: form.who, sectionId: form.sectionId }); }}>
                {Object.entries(COST_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            {form.kind === "hotel" && <div><label style={lbl} htmlFor="hc-hotel">Hotel</label>
              <select id="hc-hotel" style={{ ...sel, maxWidth: 260 }} value={form.hotelId} onChange={e => setForm({ ...form, hotelId: e.target.value })}>
                <option value="">Not in the Hotels list</option>{(hotels ?? []).map(h => <option key={h.id} value={h.id}>{h.name}{h.city ? `, ${h.city}` : ""}</option>)}</select></div>}
            <div className="flex-1 min-w-[180px]"><label style={lbl} htmlFor="hc-what">{form.kind === "hotel" ? (form.hotelId ? "Name (blank for the hotel's)" : "Hotel name") : "What it is"}</label>
              <input id="hc-what" style={input} maxLength={160} value={form.what} onChange={e => setForm({ ...form, what: e.target.value })}
                placeholder={{ hotel: "e.g. Premier Inn Salford", travel: "e.g. Train London to Manchester", mileage: "e.g. Van, warehouse to venue and back", per_diem: "e.g. Food allowance", expense: "e.g. Parking" }[form.kind]} /></div>
          </div>
          <div className="flex gap-2 items-end flex-wrap">
            <div><label style={lbl} htmlFor="hc-crew">For</label>
              <select id="hc-crew" style={{ ...sel, maxWidth: 220 }} value={form.crewId} onChange={e => setForm({ ...form, crewId: e.target.value })}>
                <option value="">Someone else, or the team</option>{st.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                {form.crewId && !st.people.some(p => String(p.id) === form.crewId) && <option value={form.crewId}>{st.costs.find(c => String(c.crewId) === form.crewId)?.crew?.name ?? "Booked person"}</option>}</select></div>
            {!form.crewId && <div><label style={lbl} htmlFor="hc-who">Name (optional)</label>
              <input id="hc-who" style={{ ...input, width: 180 }} maxLength={120} value={form.who} onChange={e => setForm({ ...form, who: e.target.value })} placeholder="e.g. Driver, Whole crew" /></div>}
            {sections.length > 0 && <div><label style={lbl} htmlFor="hc-sec">Section</label>
              <select id="hc-sec" style={sel} value={form.sectionId} onChange={e => setForm({ ...form, sectionId: e.target.value })}>
                <option value="">No section</option>{sections.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>}
          </div>
          <div className="flex gap-2 items-end flex-wrap">
            <div><label style={lbl} htmlFor="hc-date">{form.kind === "hotel" ? "Check in" : "Date (optional)"}</label>
              <input id="hc-date" type="date" style={{ ...input, width: "auto" }} value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></div>
            {form.kind === "hotel" ? <>
              <div><label style={lbl} htmlFor="hc-end">Check out</label>
                <input id="hc-end" type="date" style={{ ...input, width: "auto" }} min={form.date || undefined} value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} /></div>
              <div><label style={lbl} htmlFor="hc-rooms">Rooms</label>
                <input id="hc-rooms" style={{ ...input, width: 64 }} inputMode="numeric" value={form.rooms} onChange={e => setForm({ ...form, rooms: e.target.value })} /></div>
              <span className="text-xs pb-2" style={muted}>{nights > 0 ? `${nights} night${nights === 1 ? "" : "s"}${Number(form.rooms) > 1 ? ` × ${form.rooms} rooms` : ""}` : "Check-out is after check-in"}</span>
            </> : <div><label style={lbl} htmlFor="hc-qty">How many {unit[1]}</label>
              <input id="hc-qty" style={{ ...input, width: 80 }} inputMode="decimal" value={form.quantity} onChange={e => setForm({ ...form, quantity: e.target.value })} /></div>}
            <div><label style={lbl} htmlFor="hc-cost">Costs us £ a {form.kind === "hotel" ? "room a night" : unit[0]}</label>
              <input id="hc-cost" style={{ ...input, width: 100 }} inputMode="decimal" value={form.unitCost} onChange={e => setForm({ ...form, unitCost: e.target.value })} /></div>
            <div><label style={lbl} htmlFor="hc-price">Charge the client £ each (optional)</label>
              <input id="hc-price" style={{ ...input, width: 100 }} inputMode="decimal" value={form.unitPrice} onChange={e => setForm({ ...form, unitPrice: e.target.value })} placeholder="Not charged" /></div>
            <span className="text-sm font-bold pb-2">{qty > 0 && form.unitCost !== "" ? `Costs us ${gbp(Math.round(qty * (Number(form.unitCost) || 0) * 100) / 100)}` : ""}</span>
          </div>
          <div className="flex gap-2 items-end flex-wrap">
            <div><label style={lbl} htmlFor="hc-sup">{form.kind === "mileage" || form.kind === "per_diem" ? "Paid to (optional)" : "Supplier (optional)"}</label>
              <input id="hc-sup" style={{ ...input, width: 180 }} maxLength={160} value={form.supplierName} onChange={e => setForm({ ...form, supplierName: e.target.value })} placeholder={form.kind === "hotel" ? "The hotel" : ""} /></div>
            <div><label style={lbl} htmlFor="hc-ref">Booking reference</label>
              <input id="hc-ref" style={{ ...input, width: 140 }} maxLength={80} value={form.reference} onChange={e => setForm({ ...form, reference: e.target.value })} /></div>
            <div><label style={lbl} htmlFor="hc-st">Booked?</label>
              <select id="hc-st" style={sel} value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
                {Object.entries(COST_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div className="flex-1 min-w-[180px]"><label style={lbl} htmlFor="hc-notes">Notes</label>
              <input id="hc-notes" style={input} maxLength={1000} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <div className="flex gap-2">
            <button type="button" style={btnSolid} disabled={busy} onClick={save}>{form.id ? "Save" : "Add"}</button>
            <button type="button" style={btnLine} onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex gap-4 flex-wrap">
          <button type="button" className="text-sm font-semibold" style={accent} onClick={() => setForm(blank("hotel", defaultDate))}>+ Add a hotel</button>
          <button type="button" className="text-sm font-semibold" style={accent} onClick={() => setForm(blank("travel", defaultDate))}>+ Add travel, mileage or an expense</button>
        </div>
      )}
    </div>
  );
}
