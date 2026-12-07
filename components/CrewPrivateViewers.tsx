"use client";

// Replacing TeamTrack, stage 1b (7 Dec 2026): on the Crew page, who can see private details. Admins
// tick the Finance people; everyone else just sees the names.
import { useEffect, useState } from "react";

type View = { named: { id: number; name: string }[]; options?: { id: number; name: string }[]; canEdit: boolean };
const muted = { color: "var(--psg-muted)" };

export default function CrewPrivateViewers() {
  const [v, setV] = useState<View | null>(null);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { fetch("/api/crew/private-viewers").then(r => (r.ok ? r.json() : null)).then(setV).catch(() => {}); }, []);
  if (!v) return null;

  async function save() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/crew/private-viewers", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userIds: picked }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't save. Try again."); return; }
      setV(d);
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  const names = v.named.map(n => n.name).join(", ");
  return (
    <div className="rounded-lg border px-4 py-3 text-sm space-y-2" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p style={muted}>
          <span className="text-white font-medium">🔒 Private details</span> (bank, NI, date of birth, passport, medical, diet, next of kin): directors{names ? ` and ${names}` : " only"}. A job&apos;s PM sees medical and diet. Every look is logged.
        </p>
        {v.canEdit && !editing && <button onClick={() => { setPicked(v.named.map(n => n.id)); setEditing(true); }} className="text-blue-400 hover:text-blue-300">Choose Finance people</button>}
      </div>
      {editing && (
        <div className="space-y-2">
          {(v.options ?? []).length === 0 ? <p style={muted}>Nobody besides admins has Finance yet.</p> : (
            <div className="flex gap-4 flex-wrap">
              {(v.options ?? []).map(o => (
                <label key={o.id} className="flex items-center gap-2 text-white">
                  <input type="checkbox" checked={picked.includes(o.id)} onChange={e => setPicked(p => (e.target.checked ? [...p, o.id] : p.filter(x => x !== o.id)))} />
                  {o.name}
                </label>
              ))}
            </div>
          )}
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <div className="flex gap-3">
            <button onClick={save} disabled={busy} className="text-white px-3 py-1.5 rounded disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
            <button onClick={() => setEditing(false)} style={muted}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
