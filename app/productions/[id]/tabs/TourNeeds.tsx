"use client";
// Venue fit check part 1 (9 Dec 2026): what this show needs from a venue, typed in metres and
// tonnes (kept in mm / kg like the venue sizes). Later parts check every tour venue against it.
import { useCallback, useEffect, useState } from "react";
import { NEED_FIELDS, NEED_GROUPS, needsSet } from "@/lib/fitCheckCore";
import { fromInput, showValue, toInput, unitOf } from "@/lib/venueDirectoryCore";
import { inp, inpStyle, sendJson } from "../shared";

type Needs = Record<string, unknown> & { notes?: string | null; updatedAt?: string };

export default function TourNeeds({ prodId, onSaved }: { prodId: number; onSaved?: () => void }) {
  const [needs, setNeeds] = useState<Needs | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/productions/${prodId}/fit-needs`);
    if (r.ok) { const j = await r.json(); setNeeds(j.needs); setCanEdit(!!j.canEdit); }
    setLoaded(true);
  }, [prodId]);
  useEffect(() => { void load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect -- loads the needs once the tab shows

  function startEdit() {
    setForm({ ...Object.fromEntries(NEED_FIELDS.map(f => [f.key, toInput(f, needs?.[f.key])])), notes: needs?.notes ?? "" });
    setError(""); setEditing(true); setOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    let body: Record<string, unknown>;
    try { body = { ...Object.fromEntries(NEED_FIELDS.map(f => [f.key, fromInput(f, form[f.key] ?? "")])), notes: form.notes ?? "" }; }
    catch (err) { setError((err as Error).message); return; }
    setSaving(true);
    const r = await sendJson(`/api/productions/${prodId}/fit-needs`, "PUT", body);
    setSaving(false);
    if (!r.ok) { setError((await r.json().catch(() => ({}))).error ?? "Couldn't save"); return; }
    const j = await r.json();
    setNeeds(j.needs); setEditing(false);
    onSaved?.();
  }

  if (!loaded) return null;
  const count = needsSet(needs);
  const muted = { color: "var(--psg-muted)" };

  return (
    <section className="rounded-lg border" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)" }} aria-label="What this show needs from a venue">
      <div className="flex items-center justify-between gap-3 p-4">
        <button type="button" onClick={() => setOpen(o => !o)} className="text-left min-w-0" aria-expanded={open}>
          <h3 className="text-sm font-semibold text-white">What this show needs from a venue</h3>
          <p className="text-xs mt-0.5" style={muted}>
            {count ? `${count} ${count === 1 ? "need" : "needs"} set · each venue on the tour will be checked against these` : "Not set yet · add the sizes the set and trucks need, so each venue can be checked"}
          </p>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          {canEdit && !editing && <button type="button" onClick={startEdit} className="text-xs px-3 py-1.5 rounded border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{count || needs?.notes ? "Edit" : "Add needs"}</button>}
          <button type="button" onClick={() => setOpen(o => !o)} className="text-xs px-2 py-1.5" style={muted} aria-label={open ? "Hide" : "Show"}>{open ? "▲" : "▼"}</button>
        </div>
      </div>

      {open && !editing && (
        <div className="px-4 pb-4 space-y-3">
          {!count && !needs?.notes && <p className="text-xs" style={muted}>Nothing set yet.</p>}
          {NEED_GROUPS.map(g => {
            const rows = g.fields.filter(f => needs?.[f.key] != null);
            if (!rows.length) return null;
            return (
              <div key={g.title}>
                <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={muted}>{g.title}</p>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                  {rows.map(f => (
                    <div key={f.key} className="flex justify-between gap-3 text-sm">
                      <dt style={muted}>{f.label}</dt><dd className="text-white text-right">{showValue(f, needs?.[f.key])}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })}
          {needs?.notes && <p className="text-sm text-white whitespace-pre-wrap"><span style={muted}>Notes: </span>{needs.notes}</p>}
        </div>
      )}

      {editing && (
        <form onSubmit={save} className="px-4 pb-4 space-y-4">
          <p className="text-xs" style={muted}>Sizes in metres (e.g. 9.5), weights in tonnes. Leave a box blank if it doesn&apos;t matter for this show.</p>
          {NEED_GROUPS.map(g => (
            <fieldset key={g.title} className="space-y-2">
              <legend className="text-xs font-semibold uppercase tracking-widest" style={muted}>{g.title}</legend>
              {g.hint && <p className="text-xs" style={muted}>{g.hint}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {g.fields.map(f => {
                  const unit = unitOf(f);
                  return (
                    <label key={f.key} className="block text-xs" style={muted}>
                      {f.label}
                      <span className="flex items-center gap-2 mt-1">
                        <input className={inp} style={inpStyle} inputMode="decimal" value={form[f.key] ?? ""} onChange={e => setForm(s => ({ ...s, [f.key]: e.target.value }))} />
                        {unit && <span className="text-xs w-3" style={muted}>{unit}</span>}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <label className="block text-xs" style={muted}>
            Notes for venues (e.g. needs a level dock, floor must take screws)
            <textarea className={`${inp} mt-1`} style={inpStyle} rows={2} maxLength={2000} value={form.notes ?? ""} onChange={e => setForm(s => ({ ...s, notes: e.target.value }))} />
          </label>
          {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="text-xs px-3 py-1.5 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : "Save needs"}</button>
            <button type="button" onClick={() => { setEditing(false); setError(""); }} className="text-xs px-3 py-1.5 rounded border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
