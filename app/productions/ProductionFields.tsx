"use client";
// A production's settings (2 Dec 2026): the same fields when a production is added (New Production)
// and when it's edited (Edit on the production), so nothing has to be filled in twice.
import SearchSelect from "@/components/SearchSelect";
import VenuePicker from "@/components/VenuePicker";
import { useEffect, useState } from "react";
import { F, inp, inpStyle, STATUS_OPTS, ANN_OPTS, ANN_LABELS, type VenueRef } from "./[id]/shared";

export type ProdForm = {
  name: string; type: string; venue: string; venueId: string; isTour: boolean; startDate: string; endDate: string;
  status: string; announcementStatus: string; internalStatus: string; productionManager: string; color: string;
  notes: string; sharepointUrl: string; bdClientId: string; entityId: string;
};

export const BLANK_PROD: ProdForm = {
  name: "", type: "Play", venue: "", venueId: "", isTour: false, startDate: "", endDate: "", status: "planning",
  announcementStatus: "not_announced", internalStatus: "pencil", productionManager: "", color: "", notes: "",
  sharepointUrl: "", bdClientId: "", entityId: "",
};

const TYPES = ["Play", "Musical", "Opera", "Dance", "Comedy", "Drama", "Physical Theatre", "Other"];
const COLOURS = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#a855f7"];

/** The lists the pickers need: venues, BD clients and companies. */
export function useProductionLists() {
  const [venues, setVenues] = useState<VenueRef[]>([]);
  const [clients, setClients] = useState<{ id: number; name: string; type: string }[]>([]);
  const [entities, setEntities] = useState<{ id: number; name: string; archived: boolean; shortName?: string | null }[]>([]);
  const [staff, setStaff] = useState<{ id: number; name: string }[]>([]);
  useEffect(() => {
    const get = <T,>(url: string, set: (v: T[]) => void) => fetch(url).then(r => r.json()).then(d => { if (Array.isArray(d)) set(d); }).catch(() => {});
    get("/api/venues?list=1", setVenues); get("/api/clients", setClients); get("/api/entities", setEntities); get("/api/users?staff=1", setStaff);
  }, []);
  return { venues, clients, entities, staff };
}

export function ProductionFields({ form, set, lists, logo, requireEntity = false }: {
  form: ProdForm;
  /** New Production: a company must be picked (14 Dec 2026) */
  requireEntity?: boolean;
  set: (patch: Partial<ProdForm>) => void;
  lists: ReturnType<typeof useProductionLists>;
  logo: React.ReactNode;
}) {
  const { venues, clients, entities, staff } = lists;
  return (
    <>
      <F label="Name *"><input required className={inp} style={inpStyle} value={form.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Hamlet" /></F>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <F label="Type">
          <input list="prod-types" className={inp} style={inpStyle} value={form.type} onChange={e => set({ type: e.target.value })} />
          <datalist id="prod-types">{TYPES.map(t => <option key={t} value={t} />)}</datalist>
        </F>
        <F label="Status"><select className={inp} style={inpStyle} value={form.status} onChange={e => set({ status: e.target.value })}>{STATUS_OPTS.map(s => <option key={s}>{s}</option>)}</select></F>
        <F label="Announcement"><select className={inp} style={inpStyle} value={form.announcementStatus} onChange={e => set({ announcementStatus: e.target.value })}>{ANN_OPTS.map(s => <option key={s} value={s}>{ANN_LABELS[s]}</option>)}</select></F>
        <F label="Internal status">
          <div className="flex gap-2">
            {["pencil", "confirmed"].map(s => (
              <button key={s} type="button" onClick={() => set({ internalStatus: s })} aria-pressed={form.internalStatus === s}
                className="flex-1 py-2 rounded text-xs font-bold uppercase tracking-wider border transition-colors"
                style={{
                  borderColor: form.internalStatus === s ? (s === "confirmed" ? "#10b981" : "#f59e0b") : "var(--psg-card-border)",
                  backgroundColor: form.internalStatus === s ? (s === "confirmed" ? "rgba(16,185,129,0.2)" : "rgba(245,158,11,0.2)") : "transparent",
                  color: form.internalStatus === s ? (s === "confirmed" ? "#10b981" : "#f59e0b") : "var(--psg-muted)",
                }}>
                {s === "confirmed" ? "Confirmed" : "Pencil"}
              </button>
            ))}
          </div>
        </F>
      </div>
      <F label="Proj Lead / Production Manager"><PmPicker value={form.productionManager} staff={staff} onChange={v => set({ productionManager: v })} /></F>
      <F label={requireEntity ? "Company (entity) *" : "Company (entity)"}>
        <select className={inp} style={inpStyle} value={form.entityId} required={requireEntity} onChange={e => set({ entityId: e.target.value })}>
          <option value="">{requireEntity ? "Pick a company" : "— none —"}</option>
          {entities.filter(en => !en.archived || String(en.id) === form.entityId).map(en => <option key={en.id} value={en.id}>{en.name}</option>)}
        </select>
      </F>
      <F label="Client (from BD)">
        <SearchSelect className={inp} style={inpStyle} listStyle={{ ...inpStyle, color: "#fff" }} value={String(form.bdClientId ?? "")} placeholder="Type a client's name" noneLabel="None" options={clients.map(c => ({ value: String(c.id), label: c.name, hint: c.type }))} onChange={v => set({ bdClientId: v })} />
      </F>
      <F label="Venue (from database)">
        <VenuePicker venues={venues} value={form.venueId} onPick={v => set({ venueId: v ? String(v.id) : "" })} className={inp} style={inpStyle} listStyle={{ ...inpStyle, color: "#fff" }} noneLabel="None: use the freetext below" />
      </F>
      <F label="Venue (freetext override)"><input className={inp} style={inpStyle} value={form.venue} onChange={e => set({ venue: e.target.value })} placeholder="Leave blank if using venue above" /></F>
      <label className="flex items-center gap-2 text-sm text-white cursor-pointer">
        <input type="checkbox" checked={form.isTour} onChange={e => set({ isTour: e.target.checked })} />
        This is a touring production
      </label>
      <div className="grid grid-cols-2 gap-3">
        <F label="Start Date"><input type="date" className={inp} style={inpStyle} value={form.startDate} onChange={e => set({ startDate: e.target.value })} /></F>
        <F label="End Date"><input type="date" min={form.startDate || undefined} className={inp} style={inpStyle} value={form.endDate} onChange={e => set({ endDate: e.target.value })} /></F>
      </div>
      <F label="Calendar Colour">
        <div className="flex items-center gap-2 flex-wrap">
          {COLOURS.map(c => (
            <button key={c} type="button" onClick={() => set({ color: c })} aria-label={`Colour ${c}`} aria-pressed={form.color === c}
              className="w-6 h-6 rounded-full border-2 transition-transform hover:scale-110"
              style={{ backgroundColor: c, borderColor: form.color === c ? "white" : "transparent" }} />
          ))}
          <input type="color" value={form.color || "#3b82f6"} onChange={e => set({ color: e.target.value })} aria-label="Custom colour"
            className="w-6 h-6 rounded cursor-pointer border-0 p-0" title="Custom colour" style={{ backgroundColor: "transparent" }} />
        </div>
      </F>
      <F label="SharePoint Folder URL"><input type="url" className={inp} style={inpStyle} value={form.sharepointUrl} onChange={e => set({ sharepointUrl: e.target.value })} placeholder="https://..." /></F>
      <F label="Notes"><textarea rows={2} className={inp} style={inpStyle} value={form.notes} onChange={e => set({ notes: e.target.value })} /></F>
      <div>
        <label className="block text-xs mb-1.5" style={{ color: "var(--psg-muted)" }}>Production Logo</label>
        {logo}
      </div>
    </>
  );
}

/** Pick the production manager from the staff list. "Someone else…" types a name instead (a freelancer,
 *  or two people like "Toby / Tom"); a saved name that isn't on the list opens as typed. */
function PmPicker({ value, staff, onChange }: { value: string; staff: { id: number; name: string }[]; onChange: (v: string) => void }) {
  const onList = !value || staff.some(s => s.name === value);
  const [typing, setTyping] = useState(false);
  const showText = typing || (!onList && staff.length > 0);
  if (staff.length === 0 && !typing) {
    // the list hasn't loaded (or there's no staff list): typing still works
    return <input className={inp} style={inpStyle} value={value} onChange={e => onChange(e.target.value)} placeholder="e.g. Toby / Tom" />;
  }
  if (showText) {
    return (
      <div className="flex gap-2">
        <input autoFocus={typing} className={inp} style={inpStyle} value={value} onChange={e => onChange(e.target.value)} placeholder="e.g. Toby / Tom" aria-label="Production manager name" />
        <button type="button" onClick={() => { setTyping(false); onChange(""); }} className="text-xs px-2 shrink-0" style={{ color: "var(--psg-muted)" }}>Pick from list</button>
      </div>
    );
  }
  return (
    <select className={inp} style={inpStyle} value={value} onChange={e => { if (e.target.value === "__other") { setTyping(true); onChange(""); } else onChange(e.target.value); }}>
      <option value="">— none —</option>
      {staff.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
      <option value="__other">Someone else…</option>
    </select>
  );
}
