"use client";
// The shared venue directory sections on the Venues page (6 Dec 2026). PSG staff edit each section in place;
// saving a section marks it checked today, so old details show as old.

import { useEffect, useState } from "react";
import {
  SECTIONS, ROOM_SIDES, type Field, type SectionKey, type Room,
  fromInput, toInput, showValue, unitOf, isStale, DirectoryInputError,
} from "@/lib/venueDirectoryCore";
import { type CheckItem } from "@/lib/venueSizesCore";

type Directory = {
  id: number; aliases: string | null; operator: string | null; country: string; techSpecDate: string | null;
  checkedAt: Record<string, string>;
  dropOff: Record<string, unknown> | null;
  detail: Record<string, unknown> | null;
  dressingRooms: (Room & { id: number })[];
  toCheck: CheckItem[];
  sources?: Record<string, { docId: number; name: string; modified: string }>;
  canEdit: boolean;
};

/** A faint mark after a value the AI read from a venue file: the file's name on hover, click to open it. */
function FromFile({ src }: { src?: { docId: number; name: string; modified: string } }) {
  if (!src) return null;
  const when = new Date(src.modified).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return (
    <a href={`/api/venue-documents/${src.docId}`} target="_blank" rel="noreferrer" title={`From ${src.name} (${when})`} aria-label={`From ${src.name}`}
      className="shrink-0 self-start opacity-30 hover:opacity-80 transition-opacity" style={muted}>
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M4 1.5h5.5L13 5v9.5H4z" /><path d="M9.5 1.5V5H13" /></svg>
    </a>
  );
}

const inp = "w-full rounded px-2 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = { color: "var(--psg-blue)", backgroundColor: "rgba(59,130,246,0.1)" };

function valuesOf(d: Directory, key: SectionKey): Record<string, unknown> {
  const s = SECTIONS.find(x => x.key === key)!;
  const src = s.table === "venue" ? (d as unknown as Record<string, unknown>) : s.table === "dropOff" ? d.dropOff ?? {} : d.detail ?? {};
  return Object.fromEntries(s.fields.map(f => [f.key, src[f.key] ?? null]));
}

function Checked({ iso }: { iso?: string }) {
  if (!iso) return <span className="text-xs" style={muted}>Not checked yet</span>;
  const day = new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return isStale(iso)
    ? <span className="text-xs" style={{ color: "#fbbf24" }}>Checked {day}: may be out of date</span>
    : <span className="text-xs" style={muted}>Checked {day}</span>;
}

// "Still right" (14 Dec 2026): someone has looked and nothing has changed, so it counts as checked today
function StillRight({ d, sectionKey, onSaved }: { d: Directory; sectionKey: string; onSaved: (d: Directory) => void }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    const r = await fetch(`/api/venues/${d.id}/directory`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ section: sectionKey, confirm: true }) }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (j) onSaved(j as Directory);
  }
  return <button onClick={go} disabled={busy} className="text-xs px-2 py-0.5 rounded disabled:opacity-50" style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }} title="Mark it checked today without changing anything">{busy ? "…" : "✓ Still right"}</button>;
}

function Input({ field, value, onChange }: { field: Field; value: string; onChange: (v: string) => void }) {
  const k = field.kind;
  if (k === "long") return <textarea className={inp} style={inpStyle} rows={2} value={value} onChange={e => onChange(e.target.value)} placeholder={field.hint} />;
  if (k === "bool") return (
    <select className={inp} style={inpStyle} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">Not known</option><option value="yes">Yes</option><option value="no">No</option>
    </select>
  );
  if (typeof k === "object") return (
    <select className={inp} style={inpStyle} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">Not known</option>
      {k.choice.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
  const unit = unitOf(field);
  return (
    <div className="flex items-center gap-1">
      <input className={inp} style={inpStyle} type={k === "date" ? "date" : "text"} inputMode={unit || k === "int" ? "decimal" : undefined}
        value={value} onChange={e => onChange(e.target.value)} placeholder={field.hint} />
      {unit && <span className="text-xs w-3" style={muted}>{unit}</span>}
    </div>
  );
}

/** Sizes read from the tech spec that the Hub wasn't sure of: staff use the suggestion or turn it down. */
function Questions({ d, sectionKey, onAnswered }: { d: Directory; sectionKey: SectionKey; onAnswered: () => void }) {
  const items = d.toCheck.filter(i => i.section === sectionKey);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!items.length) return null;
  const field = (key: string) => SECTIONS.find(s => s.key === sectionKey)!.fields.find(f => f.key === key);
  async function answer(item: CheckItem, use: boolean) {
    setBusy(item.field); setError(null);
    const r = await fetch(`/api/venues/${d.id}/sizes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ field: item.field, use }) }).catch(() => null);
    setBusy(null);
    if (!r?.ok) { setError((await r?.json().catch(() => null))?.error ?? "Couldn't save. Try again."); return; }
    onAnswered();
  }
  return (
    <div className="rounded p-3 mb-3 space-y-2" style={{ backgroundColor: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.3)" }}>
      <div className="text-xs font-medium" style={{ color: "#fbbf24" }}>Sizes to check: read from the tech spec, but not clear enough to fill in</div>
      {items.map(item => {
        const f = field(item.field);
        const suggestion = f && item.suggest !== null ? showValue(f, item.suggest) : null;
        return (
          <div key={item.field} className="text-sm space-y-1">
            <div><span className="font-medium">{item.label}</span><span className="text-xs ml-2" style={muted}>“{item.text}”</span></div>
            {d.canEdit && (
              <div className="flex flex-wrap gap-2">
                {suggestion && <button disabled={busy === item.field} onClick={() => answer(item, true)} className="text-xs px-2 py-0.5 rounded disabled:opacity-50" style={btn}>Use {suggestion}</button>}
                <button disabled={busy === item.field} onClick={() => answer(item, false)} className="text-xs px-2 py-0.5 rounded disabled:opacity-50" style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }}>{suggestion ? "Not this" : "Dismiss"}</button>
                {!suggestion && <span className="text-xs" style={muted}>Press Edit to type it in.</span>}
              </div>
            )}
          </div>
        );
      })}
      {error && <div className="text-xs" style={{ color: "#f87171" }}>{error}</div>}
    </div>
  );
}

function SectionBlock({ d, sectionKey, onSaved, reload }: { d: Directory; sectionKey: SectionKey; onSaved: (d: Directory) => void; reload: () => void }) {
  const section = SECTIONS.find(s => s.key === sectionKey)!;
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const values = valuesOf(d, sectionKey);
  const filled = section.fields.filter(f => showValue(f, values[f.key]) !== null);

  function edit() {
    setError(null);
    setForm(Object.fromEntries(section.fields.map(f => [f.key, toInput(f, values[f.key])])));
  }
  async function save() {
    if (!form) return;
    let out: Record<string, unknown>;
    try {
      out = Object.fromEntries(section.fields.map(f => [f.key, fromInput(f, form[f.key] ?? "")]));
    } catch (e) {
      setError(e instanceof DirectoryInputError ? e.message : "Check the numbers");
      return;
    }
    setSaving(true);
    const r = await fetch(`/api/venues/${d.id}/directory`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ section: sectionKey, values: out }) }).catch(() => null);
    setSaving(false);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok) { setError(j?.error ?? "Couldn't save. Try again."); return; }
    setForm(null);
    onSaved(j as Directory);
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="text-xs font-semibold uppercase tracking-widest" style={muted}>{section.title}</div>
        <div className="flex items-center gap-2">
          <Checked iso={d.checkedAt[sectionKey]} />
          {d.canEdit && !form && filled.length > 0 && <StillRight d={d} sectionKey={sectionKey} onSaved={onSaved} />}
          {d.canEdit && !form && <button onClick={edit} className="text-xs px-2 py-0.5 rounded" style={btn}>Edit</button>}
        </div>
      </div>
      {!form && <Questions d={d} sectionKey={sectionKey} onAnswered={reload} />}
      {form ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2">
            {section.fields.map(f => (
              <label key={f.key} className={`block ${f.kind === "long" ? "sm:col-span-2" : ""}`}>
                <span className="block text-xs mb-0.5" style={muted}>{f.label}</span>
                <Input field={f} value={form[f.key] ?? ""} onChange={v => setForm({ ...form, [f.key]: v })} />
              </label>
            ))}
          </div>
          {error && <div className="text-xs" style={{ color: "#f87171" }}>{error}</div>}
          <div className="flex gap-2">
            <button onClick={save} disabled={saving} className="text-xs px-3 py-1.5 rounded font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : "Save"}</button>
            <button onClick={() => setForm(null)} className="text-xs px-3 py-1.5 rounded" style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }}>Cancel</button>
          </div>
        </div>
      ) : filled.length === 0 ? (
        <div className="text-sm" style={muted}>Nothing recorded yet.</div>
      ) : (
        <div>
          {filled.map(f => (
            <div key={f.key} className="flex gap-2 py-1.5 border-b last:border-0 text-sm" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
              <span className="w-48 shrink-0 text-xs" style={muted}>{f.label}</span>
              <span className="flex-1 whitespace-pre-wrap">{showValue(f, values[f.key])}</span>
              <FromFile src={d.sources?.[`${section.table}.${f.key}`]} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type RoomForm = { name: string; floor: string; side: string; capacity: string; shower: string; toilet: string; sink: string; stepFree: string; toStage: string; notes: string };
const yn = (b: boolean | null) => b == null ? "" : b ? "yes" : "no";
const fromYn = (s: string) => s === "yes" ? true : s === "no" ? false : null;
const BLANK_ROOM: RoomForm = { name: "", floor: "", side: "", capacity: "", shower: "", toilet: "", sink: "", stepFree: "", toStage: "", notes: "" };

function Rooms({ d, onSaved }: { d: Directory; onSaved: (d: Directory) => void }) {
  const [rows, setRows] = useState<RoomForm[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const rooms = d.dressingRooms;
  const sideName = (s: string | null) => ROOM_SIDES.find(([v]) => v === s)?.[1] ?? null;

  function edit() {
    setError(null);
    setRows(rooms.map(r => ({
      name: r.name, floor: r.floor ?? "", side: r.side ?? "", capacity: r.capacity?.toString() ?? "",
      shower: yn(r.shower), toilet: yn(r.toilet), sink: yn(r.sink), stepFree: yn(r.stepFree), toStage: r.toStage ?? "", notes: r.notes ?? "",
    })));
  }
  async function save() {
    if (!rows) return;
    const list = rows.filter(r => Object.values(r).some(v => v.trim()));
    const bad = list.findIndex(r => !r.name.trim());
    if (bad >= 0) { setError(`Room ${bad + 1}: give it a name or number`); return; }
    const capBad = list.find(r => r.capacity.trim() && !/^\d+$/.test(r.capacity.trim()));
    if (capBad) { setError(`${capBad.name}: people must be a whole number`); return; }
    setSaving(true);
    const body = { section: "rooms", rooms: list.map(r => ({
      name: r.name, floor: r.floor || null, side: r.side || null, capacity: r.capacity.trim() ? Number(r.capacity) : null,
      shower: fromYn(r.shower), toilet: fromYn(r.toilet), sink: fromYn(r.sink), stepFree: fromYn(r.stepFree), toStage: r.toStage || null, notes: r.notes || null,
    })) };
    const res = await fetch(`/api/venues/${d.id}/directory`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setSaving(false);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) { setError(j?.error ?? "Couldn't save. Try again."); return; }
    setRows(null);
    onSaved(j as Directory);
  }
  const set = (i: number, k: keyof RoomForm, v: string) => setRows(rows!.map((r, j) => j === i ? { ...r, [k]: v } : r));
  const move = (i: number, by: number) => {
    const next = [...rows!]; const [r] = next.splice(i, 1); next.splice(i + by, 0, r); setRows(next);
  };
  const ynSelect = (i: number, k: keyof RoomForm, label: string) => (
    <label className="text-xs flex items-center gap-1" style={muted}>{label}
      <select className="rounded px-1 py-0.5 text-xs text-white border" style={inpStyle} value={rows![i][k]} onChange={e => set(i, k, e.target.value)}>
        <option value="">?</option><option value="yes">Yes</option><option value="no">No</option>
      </select>
    </label>
  );

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="text-xs font-semibold uppercase tracking-widest" style={muted}>Dressing rooms{rooms.length ? ` (${rooms.length})` : ""}</div>
        <div className="flex items-center gap-2">
          <Checked iso={d.checkedAt.rooms} />
          {d.canEdit && !rows && rooms.length > 0 && <StillRight d={d} sectionKey="rooms" onSaved={onSaved} />}
          {d.canEdit && !rows && <button onClick={edit} className="text-xs px-2 py-0.5 rounded" style={btn}>Edit</button>}
        </div>
      </div>
      {rows ? (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="rounded p-2 space-y-1.5" style={{ backgroundColor: "rgba(255,255,255,0.04)" }}>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <input className={inp} style={inpStyle} aria-label="Room name or number" placeholder="Room name or number" value={r.name} onChange={e => set(i, "name", e.target.value)} />
                <input className={inp} style={inpStyle} aria-label="Floor" placeholder="Floor" value={r.floor} onChange={e => set(i, "floor", e.target.value)} />
                <select aria-label="Side" className={inp} style={inpStyle} value={r.side} onChange={e => set(i, "side", e.target.value)}>
                  <option value="">Side</option>{ROOM_SIDES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <input className={inp} style={inpStyle} aria-label="People" placeholder="People" inputMode="numeric" value={r.capacity} onChange={e => set(i, "capacity", e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-3 items-center">
                {ynSelect(i, "shower", "Shower")}{ynSelect(i, "toilet", "Toilet")}{ynSelect(i, "sink", "Sink")}{ynSelect(i, "stepFree", "Step-free")}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <input className={inp} style={inpStyle} aria-label="To the stage" placeholder="To the stage, e.g. 2 flights / 1 min" value={r.toStage} onChange={e => set(i, "toStage", e.target.value)} />
                <input className={inp} style={inpStyle} aria-label="Notes" placeholder="Notes" value={r.notes} onChange={e => set(i, "notes", e.target.value)} />
              </div>
              <div className="flex gap-1 justify-end">
                <button disabled={i === 0} onClick={() => move(i, -1)} className="text-xs px-1.5 rounded disabled:opacity-30" style={muted}>↑</button>
                <button disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="text-xs px-1.5 rounded disabled:opacity-30" style={muted}>↓</button>
                <button onClick={() => setRows(rows.filter((_, j) => j !== i))} className="text-xs px-1.5 rounded text-red-400">Remove</button>
              </div>
            </div>
          ))}
          <button onClick={() => setRows([...rows, { ...BLANK_ROOM }])} className="text-xs px-2 py-1 rounded" style={btn}>+ Add a room</button>
          {error && <div className="text-xs" style={{ color: "#f87171" }}>{error}</div>}
          <div className="flex gap-2">
            <button onClick={save} disabled={saving} className="text-xs px-3 py-1.5 rounded font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : "Save rooms"}</button>
            <button onClick={() => setRows(null)} className="text-xs px-3 py-1.5 rounded" style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }}>Cancel</button>
          </div>
        </div>
      ) : rooms.length === 0 ? (
        <div className="text-sm" style={muted}>No rooms listed yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-left" style={muted}>
              <th className="py-1 pr-2 font-medium">Room</th><th className="pr-2 font-medium">Floor</th><th className="pr-2 font-medium">Side</th>
              <th className="pr-2 font-medium">People</th><th className="pr-2 font-medium">Has</th><th className="pr-2 font-medium">To the stage</th>
            </tr></thead>
            <tbody>
              {rooms.map(r => (
                <tr key={r.id} className="border-t" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                  <td className="py-1.5 pr-2">{r.name}{r.notes && <div className="text-xs" style={muted}>{r.notes}</div>}</td>
                  <td className="pr-2">{r.floor ?? "—"}</td>
                  <td className="pr-2">{sideName(r.side) ?? "—"}</td>
                  <td className="pr-2">{r.capacity ?? "—"}</td>
                  <td className="pr-2 text-xs">{[r.shower && "Shower", r.toilet && "Toilet", r.sink && "Sink", r.stepFree && "Step-free"].filter(Boolean).join(", ") || "—"}</td>
                  <td className="pr-2">{r.toStage ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** One or more directory sections for a venue; "rooms" is the dressing room list. */
export default function VenueDirectory({ venueId, sections, onDropOffChange, onCheckCount }: { venueId: number; sections: (SectionKey | "rooms")[]; onDropOffChange?: () => void; onCheckCount?: (n: number) => void }) {
  const [d, setD] = useState<Directory | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(`/api/venues/${venueId}/directory`).then(r => r.ok ? r.json() : Promise.reject()).then(j => { if (live) { setD(j); onCheckCount?.(j.toCheck?.length ?? 0); } }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onCheckCount is a fresh arrow each render
  }, [venueId, version]);
  if (failed) return <div className="text-sm" style={muted}>Couldn&apos;t load the venue directory.</div>;
  if (!d) return <div className="text-sm" style={muted}>Loading…</div>;
  const saved = (next: Directory) => { setD(next); onCheckCount?.(next.toCheck?.length ?? 0); if (sections.includes("getin")) onDropOffChange?.(); };
  return (
    <div className="space-y-5">
      {sections.map(s => s === "rooms"
        ? <Rooms key={s} d={d} onSaved={saved} />
        : <SectionBlock key={s} d={d} sectionKey={s} onSaved={saved} reload={() => setVersion(v => v + 1)} />)}
    </div>
  );
}
