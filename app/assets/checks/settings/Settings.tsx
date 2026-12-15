"use client";

// Assets stage 2 (15 Dec 2026): each type's checks (any staff), and each company's keepers (admins change them).
import { useEffect, useState } from "react";
import { ASSET_TYPES } from "@/lib/assetsCore";
import { CHECK_KINDS, checkName } from "@/lib/assetChecksCore";
import { btn, btnMain, card, inp, muted, send, type CompanyOpt } from "../../ui";

type TC = { type: string; kind: string; label: string; intervalMonths: number };
type Keep = { keepers: Record<string, number[]>; companies: CompanyOpt[]; staff: { id: number; name: string }[]; canEdit: boolean };

function TypeRow({ type, label, initial, onSaved }: { type: string; label: string; initial: TC[]; onSaved: (all: TC[]) => void }) {
  const [list, setList] = useState(initial.map(c => ({ kind: c.kind, label: c.label, intervalMonths: String(c.intervalMonths) })));
  const [dirty, setDirty] = useState(false);
  const upd = (i: number, k: "kind" | "label" | "intervalMonths", v: string) => { setList(l => l.map((x, j) => (j === i ? { ...x, [k]: v } : x))); setDirty(true); };
  async function save() {
    const j = await send("/api/assets/check-types", "PUT", { type, checks: list.map(c => ({ ...c, intervalMonths: Number(c.intervalMonths) })) });
    if (j) { onSaved(j.checks); setDirty(false); }
  }
  return (
    <div className="flex flex-col gap-2 border-t pt-3" style={{ borderColor: "#22307A" }}>
      <strong className="text-white text-sm">{label}</strong>
      {list.length === 0 && <span className="text-sm" style={muted}>No checks.</span>}
      {list.map((c, i) => (
        <div key={i} className="flex flex-wrap gap-2 items-center">
          <select value={c.kind} onChange={e => upd(i, "kind", e.target.value)} aria-label="Kind" style={{ ...inp, width: 240 }}>{CHECK_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input value={c.label} onChange={e => upd(i, "label", e.target.value)} placeholder={c.kind === "other" ? "Name it" : "Detail (optional)"} aria-label="Detail" style={{ ...inp, width: 180 }} maxLength={80} />
          <label className="text-xs flex items-center gap-1" style={muted}>every<input value={c.intervalMonths} onChange={e => upd(i, "intervalMonths", e.target.value)} inputMode="numeric" aria-label="Months" style={{ ...inp, width: 64 }} />months</label>
          <button type="button" onClick={() => { setList(l => l.filter((_, j) => j !== i)); setDirty(true); }} className="text-xs underline" style={{ ...muted, background: "none", border: 0 }}>Remove</button>
        </div>
      ))}
      <span className="flex gap-2">
        <button type="button" onClick={() => { setList(l => [...l, { kind: "pat", label: "", intervalMonths: "12" }]); setDirty(true); }} style={btn}>Add a check</button>
        {dirty && <button type="button" onClick={save} style={btnMain}>Save {label}</button>}
      </span>
    </div>
  );
}

export default function Settings() {
  const [types, setTypes] = useState<TC[] | null>(null);
  const [keep, setKeep] = useState<Keep | null>(null);
  useEffect(() => {
    fetch("/api/assets/check-types").then(r => (r.ok ? r.json() : null)).then(j => setTypes(j?.checks ?? [])).catch(() => setTypes([]));
    fetch("/api/assets/keepers").then(r => (r.ok ? r.json() : null)).then(setKeep).catch(() => setKeep(null));
  }, []);
  async function toggle(entityId: number, userId: number) {
    if (!keep) return;
    const now = keep.keepers[String(entityId)] ?? [];
    const next = { ...keep.keepers, [String(entityId)]: now.includes(userId) ? now.filter(x => x !== userId) : [...now, userId] };
    const j = await send("/api/assets/keepers", "PUT", { keepers: next });
    if (j) setKeep(j);
  }
  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Keepers">
        <h2 className="text-lg font-bold text-white m-0">Keepers</h2>
        <p className="text-sm m-0" style={muted}>Anyone on staff can add and change assets. Each company&apos;s keepers get its overdue and failed checks in Waiting on you; with none ticked, every admin does.{keep && !keep.canEdit ? " Only an admin can change the keepers." : ""}</p>
        {!keep ? <p className="text-sm m-0" style={muted}>Loading…</p> : keep.companies.map(c => {
          const ids = keep.keepers[String(c.id)] ?? [];
          return (
            <div key={c.id} className="flex flex-col gap-1">
              <strong className="text-sm text-white">{c.name}: {ids.length ? keep.staff.filter(s => ids.includes(s.id)).map(s => s.name).join(", ") : "every admin"}</strong>
              {keep.canEdit && (
                <details><summary className="text-xs cursor-pointer" style={muted}>Pick keepers</summary>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pt-2">
                    {keep.staff.map(s => <label key={s.id} className="text-xs flex items-center gap-1" style={muted}><input type="checkbox" checked={ids.includes(s.id)} onChange={() => toggle(c.id, s.id)} />{s.name}</label>)}
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </section>
      <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="Checks for each type">
        <h2 className="text-lg font-bold text-white m-0">Checks for each type</h2>
        <p className="text-sm m-0 mb-2" style={muted}>Vehicles&apos; MOT and service stay in Night Run.</p>
        {!types ? <p className="text-sm m-0" style={muted}>Loading…</p> : Object.entries(ASSET_TYPES).map(([k, l]) => (
          <TypeRow key={`${k}-${types.filter(t => t.type === k).map(checkName).join()}`} type={k} label={l} initial={types.filter(t => t.type === k)} onSaved={setTypes} />
        ))}
      </section>
    </div>
  );
}
