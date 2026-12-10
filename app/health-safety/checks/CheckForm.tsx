"use client";

// Group H&S stage 5: setting up or changing a site check: what, where, how often, who does it, who it's
// down to, when it's next due, and the list of things to look at (one a line; blank = pass or fail).
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { UNITS, type Unit } from "@/lib/hsChecksCore";

const muted = { color: "var(--psg-muted)" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-xs" style={muted}>{label}</span>{children}</label>;
}
type Init = { id: number; name: string; place: string | null; every: number; unit: string; doneBy: string | null; ownerId: number | null; firstDue: string; items: string[] };

export default function CheckForm({ companies, staff, init, onDone, onCancel }: { companies: { id: number; name: string }[]; staff: { id: number; name: string }[]; init?: Init; onDone: (id: number) => void; onCancel: () => void }) {
  const [companyId, setCompanyId] = useState(String(companies[0]?.id ?? ""));
  const [name, setName] = useState(init?.name ?? ""), [place, setPlace] = useState(init?.place ?? "");
  const [every, setEvery] = useState(String(init?.every ?? 1)), [unit, setUnit] = useState<Unit>((init?.unit as Unit) ?? "month");
  const [doneBy, setDoneBy] = useState(init?.doneBy ?? ""), [ownerId, setOwnerId] = useState(String(init?.ownerId ?? ""));
  const [firstDue, setFirstDue] = useState(init?.firstDue.slice(0, 10) ?? "");
  const [items, setItems] = useState((init?.items ?? []).join("\n"));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const body = { companyId: Number(companyId), name, place, every: Number(every), unit, doneBy, ownerId: Number(ownerId) || null, firstDue, items: items.split("\n").map(x => x.trim()).filter(Boolean) };
    const r = await fetch(init ? `/api/hs/checks/${init.id}` : "/api/hs/checks", { method: init ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(d.error ?? "That didn't work");
    onDone(init?.id ?? d.id);
  }
  return (
    <div className="space-y-3 text-sm">
      {!init && <L label="Company"><select value={companyId} onChange={e => setCompanyId(e.target.value)} className={field} style={fieldStyle}>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></L>}
      <L label="Check"><input value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder="e.g. Fire alarm test" className={field} style={fieldStyle} /></L>
      <L label="Where"><input value={place} onChange={e => setPlace(e.target.value)} maxLength={120} placeholder="e.g. Cockshute yard, All vans" className={field} style={fieldStyle} /></L>
      <div className="grid grid-cols-2 gap-2">
        <L label="Every"><input type="number" min={1} max={60} value={every} onChange={e => setEvery(e.target.value)} className={field} style={fieldStyle} /></L>
        <L label=" "><select value={unit} onChange={e => setUnit(e.target.value as Unit)} aria-label="Days, weeks, months or years" className={field} style={fieldStyle}>{UNITS.map(u => <option key={u} value={u}>{u}s</option>)}</select></L>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <L label="Done by"><input value={doneBy} onChange={e => setDoneBy(e.target.value)} maxLength={80} placeholder="e.g. Site team, Contractor" className={field} style={fieldStyle} /></L>
        <L label="Down to (reminders, actions)"><select value={ownerId} onChange={e => setOwnerId(e.target.value)} className={field} style={fieldStyle}><option value="">No one yet</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></L>
      </div>
      <L label={init ? "Due if it's never been done" : "Next due"}><input type="date" value={firstDue} onChange={e => setFirstDue(e.target.value)} className={field} style={fieldStyle} /></L>
      <L label="Things to look at, one a line (leave blank to pass or fail it as a whole)"><textarea value={items} onChange={e => setItems(e.target.value)} rows={4} className={field} style={fieldStyle} /></L>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="text-sm px-3 py-1.5" style={muted}>Cancel</button>
        <button type="button" disabled={busy || !name.trim() || !firstDue} onClick={save} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>{busy ? "Saving…" : init ? "Save" : "Set it up"}</button>
      </div>
    </div>
  );
}
