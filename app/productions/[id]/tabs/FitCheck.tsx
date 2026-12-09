"use client";
// Venue fit check part 2 (9 Dec 2026): a venue's result against the show's needs, with each size
// opened out: what the show needs, what the venue has, and by how much.
import { useState } from "react";
import { NOTE_MAX, RESULT_TEXT, type CheckLine, type Result } from "@/lib/fitCheckCore";
import { confirmDialog } from "@/components/Dialogs";
import { inp, inpStyle, sendJson } from "../shared";

export type FitNote = { id: number; text: string; by: string; at: string; canDelete: boolean };
export type FitResult = { result: Result | "none"; lines: CheckLine[]; counts: Record<Result, number>; notes?: FitNote[] };

const COLOURS: Record<Result | "none", { fg: string; bg: string; border: string; mark: string }> = {
  pass: { fg: "#86efac", bg: "rgba(34,197,94,0.12)", border: "rgba(34,197,94,0.4)", mark: "✓" },
  tight: { fg: "#fcd34d", bg: "rgba(251,191,36,0.12)", border: "rgba(251,191,36,0.4)", mark: "!" },
  fail: { fg: "#fca5a5", bg: "rgba(239,68,68,0.12)", border: "rgba(239,68,68,0.45)", mark: "✕" },
  unknown: { fg: "#cbd5e1", bg: "rgba(148,163,184,0.12)", border: "rgba(148,163,184,0.4)", mark: "?" },
  none: { fg: "#cbd5e1", bg: "transparent", border: "rgba(148,163,184,0.3)", mark: "" },
};

export function badgeText(f: FitResult) {
  if (f.result === "unknown") return `${f.counts.unknown} ${f.counts.unknown === 1 ? "size" : "sizes"} not known`;
  if (f.result === "fail") return `Doesn't fit (${f.counts.fail})`;
  return RESULT_TEXT[f.result];
}

export function FitBadge({ fit, open, onToggle }: { fit: FitResult; open?: boolean; onToggle?: () => void }) {
  if (fit.result === "none") return null;
  const c = COLOURS[fit.result];
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} title="Venue fit: open to see each size"
      className="text-xs px-2 py-1 rounded border font-medium" style={{ color: c.fg, backgroundColor: c.bg, borderColor: c.border }}>
      <span aria-hidden>{c.mark} </span>Venue fit: {badgeText(fit)} {onToggle ? (open ? "▲" : "▼") : ""}
    </button>
  );
}

export function FitLines({ fit }: { fit: FitResult }) {
  if (!fit.lines.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead><tr style={{ color: "var(--psg-muted)" }}>
          <th className="text-left font-medium py-1 pr-3">Size</th><th className="text-left font-medium py-1 pr-3">Show needs</th>
          <th className="text-left font-medium py-1 pr-3">Venue has</th><th className="text-left font-medium py-1">Result</th>
        </tr></thead>
        <tbody>
          {fit.lines.map(l => {
            const c = COLOURS[l.result];
            return (
              <tr key={l.key} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <td className="py-1.5 pr-3 text-white">{l.label}</td>
                <td className="py-1.5 pr-3 text-white">{l.need}</td>
                <td className="py-1.5 pr-3" style={{ color: l.have ? "white" : "var(--psg-muted)" }}>{l.have ?? "Not known"}</td>
                <td className="py-1.5" style={{ color: c.fg }}><span aria-hidden>{c.mark} </span>{RESULT_TEXT[l.result]} · <span style={{ color: "var(--psg-muted)" }}>{l.why}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Part 3: "⚑ 2 known problems" beside the fit badge. */
export function NotesBadge({ count, open, onToggle }: { count: number; open?: boolean; onToggle?: () => void }) {
  if (!count) return null;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} title="Known problems at this venue"
      className="text-xs px-2 py-1 rounded border font-medium" style={{ color: "#fdba74", backgroundColor: "rgba(249,115,22,0.12)", borderColor: "rgba(249,115,22,0.45)" }}>
      <span aria-hidden>⚑ </span>{count} known {count === 1 ? "problem" : "problems"} {onToggle ? (open ? "▲" : "▼") : ""}
    </button>
  );
}

export function NotesList({ notes, prodId, onChange }: { notes: FitNote[]; prodId?: number; onChange?: () => void }) {
  if (!notes.length) return null;
  async function remove(n: FitNote) {
    if (!prodId || !await confirmDialog("Remove this venue problem? It goes from every tour.")) return;
    await fetch(`/api/productions/${prodId}/fit-notes?noteId=${n.id}`, { method: "DELETE" });
    onChange?.();
  }
  return (
    <ul className="space-y-1.5">
      {notes.map(n => (
        <li key={n.id} className="text-sm rounded border px-3 py-2 flex items-start justify-between gap-3" style={{ borderColor: "rgba(249,115,22,0.35)", backgroundColor: "rgba(249,115,22,0.06)" }}>
          <span className="min-w-0">
            <span className="text-white whitespace-pre-wrap">{n.text}</span>
            <span className="block text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>{n.by} · {new Date(n.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
          </span>
          {n.canDelete && prodId && <button type="button" onClick={() => void remove(n)} className="text-xs shrink-0" style={{ color: "var(--psg-muted)" }} aria-label="Remove this problem">Remove</button>}
        </li>
      ))}
    </ul>
  );
}

function AddNote({ prodId, venueId, onChange }: { prodId: number; venueId: number; onChange: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setSaving(true);
    const r = await sendJson(`/api/productions/${prodId}/fit-notes`, "POST", { venueId, text });
    setSaving(false);
    if (!r.ok) { setError((await r.json().catch(() => ({}))).error ?? "Couldn't save"); return; }
    setText(""); onChange();
  }
  return (
    <form onSubmit={add} className="space-y-1">
      <label className="block text-xs" style={{ color: "var(--psg-muted)" }}>
        Add a known problem at this venue (shows on every tour that goes there)
        <span className="flex gap-2 mt-1">
          <input className={inp} style={inpStyle} maxLength={NOTE_MAX} value={text} onChange={e => setText(e.target.value)} placeholder="e.g. Trucks must reverse in off the main road; book a banksman" />
          <button type="submit" disabled={saving || !text.trim()} className="text-xs px-3 rounded text-white shrink-0 disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Adding…" : "Add"}</button>
        </span>
      </label>
      {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
    </form>
  );
}

/** The badges plus their opened-out lists, for one tour stop. */
export function StopFit({ fit, prodId, venueId, canEdit, onChange }: { fit: FitResult | undefined; prodId: number; venueId: number; canEdit: boolean; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  if (!fit) return null;
  const notes = fit.notes ?? [];
  const hasFit = fit.result !== "none";
  if (!hasFit && !notes.length && !canEdit) return null;
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        {hasFit && <FitBadge fit={fit} open={open} onToggle={() => setOpen(o => !o)} />}
        <NotesBadge count={notes.length} open={open} onToggle={() => setOpen(o => !o)} />
        {!hasFit && !notes.length && canEdit && (
          <button type="button" onClick={() => setOpen(o => !o)} className="text-xs" style={{ color: "var(--psg-muted)" }} aria-expanded={open}>⚑ Add a venue problem</button>
        )}
      </div>
      {open && (
        <div className="space-y-3">
          {hasFit && <FitLines fit={fit} />}
          <NotesList notes={notes} prodId={prodId} onChange={onChange} />
          {canEdit && <AddNote prodId={prodId} venueId={venueId} onChange={onChange} />}
        </div>
      )}
    </div>
  );
}
