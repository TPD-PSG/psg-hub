"use client";
// A venue's logo and get-in notes (14 Dec 2026), for PSG staff. Get-in notes are the venue fit check's
// known problems too, so a tour going there sees them, and they go in the venue pack for each stop.
import { useEffect, useRef, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";

type Note = { id: number; text: string; createdAt: string; by: string | null; canRemove: boolean };
const muted = { color: "var(--psg-muted)" };
const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const fail = async (r: Response | null) => { await alertDialog((await r?.json().catch(() => null))?.error ?? "Couldn't reach the Hub. Check your connection and try again."); };

/** The logo beside the venue's name: click to add or change it (staff), with a remove link. */
export function VenueLogo({ venueId, has, onChange }: { venueId: number; has: boolean; onChange: (has: boolean) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState(0); // cache-buster after a change
  async function upload(f: File) {
    const fd = new FormData(); fd.append("logo", f);
    setBusy(true);
    const r = await fetch(`/api/venues/${venueId}/logo`, { method: "POST", body: fd }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return fail(r);
    setV(x => x + 1); onChange(true);
  }
  async function remove() {
    if (!await confirmDialog("Remove this venue's logo?")) return;
    const r = await fetch(`/api/venues/${venueId}/logo`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return fail(r);
    onChange(false);
  }
  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <button type="button" disabled={busy} onClick={() => file.current?.click()} title={has ? "Change the logo" : "Add the venue's logo"}
        className="w-16 h-12 rounded border flex items-center justify-center overflow-hidden bg-white/5 hover:bg-white/10" style={{ borderColor: "var(--psg-card-border)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {has ? <img src={`/api/venues/${venueId}/logo?v=${v}`} alt="Venue logo" className="max-w-full max-h-full object-contain" /> : <span className="text-[10px] leading-tight text-center" style={muted}>{busy ? "Adding…" : "+ Logo"}</span>}
      </button>
      {has && <button type="button" onClick={remove} className="text-[10px] text-red-400 hover:text-red-300">Remove</button>}
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Venue logo file"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
    </div>
  );
}

/** What we learnt getting in here, newest first, with who wrote it and when. */
export function VenueGetInNotes({ venueId }: { venueId: number }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  async function load() {
    const j = await fetch(`/api/venues/${venueId}/get-in-notes`).then(r => (r.ok ? r.json() : null)).catch(() => null);
    setNotes(Array.isArray(j) ? j : null);
  }
  useEffect(() => {
    let live = true;
    fetch(`/api/venues/${venueId}/get-in-notes`).then(r => (r.ok ? r.json() : null)).then(j => { if (live) setNotes(Array.isArray(j) ? j : null); }).catch(() => {});
    return () => { live = false; };
  }, [venueId]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    const r = await fetch(`/api/venues/${venueId}/get-in-notes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return fail(r);
    setText(""); await load();
  }
  async function remove(n: Note) {
    if (!await confirmDialog("Remove this get-in note?")) return;
    const r = await fetch(`/api/venues/${venueId}/get-in-notes?noteId=${n.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return fail(r);
    await load();
  }
  if (notes === null) return null; // not staff, or offline
  const shown = all ? notes : notes.slice(0, 5);
  return (
    <div aria-label="Get-in notes">
      <div className="text-xs font-semibold uppercase tracking-widest mb-1" style={muted}>Get-in notes{notes.length ? ` (${notes.length})` : ""}</div>
      <p className="text-xs mb-2" style={muted}>What we learnt getting in here. Shown on every tour going here and in its venue packs.</p>
      {notes.length > 0 && (
        <ul className="space-y-1.5 text-sm mb-2">
          {shown.map(n => (
            <li key={n.id} className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <div className="whitespace-pre-wrap text-white">{n.text}</div>
                <div className="text-xs" style={muted}>{[n.by, new Date(n.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })].filter(Boolean).join(" · ")}</div>
              </div>
              {n.canRemove && <button type="button" onClick={() => remove(n)} aria-label="Remove this note" className="text-xs text-red-400 hover:text-red-300 shrink-0">✕</button>}
            </li>
          ))}
        </ul>
      )}
      {notes.length > 5 && <button type="button" onClick={() => setAll(a => !a)} className="text-xs text-blue-400 mb-2">{all ? "Show fewer" : `Show all ${notes.length}`}</button>}
      <form onSubmit={add} className="flex gap-2">
        <input aria-label="New get-in note" placeholder="e.g. Dock opens 8am; 7.5t max on the street" className={inp} style={inpStyle} value={text} onChange={e => setText(e.target.value)} />
        <button type="submit" disabled={busy || !text.trim()} className="text-sm px-3 rounded font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Add</button>
      </form>
    </div>
  );
}
