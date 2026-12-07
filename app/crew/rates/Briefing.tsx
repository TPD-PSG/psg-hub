"use client";

// Replacing TeamTrack, stage 5c (7 Dec 2026): the standard briefing crew sign every day before they can
// clock in. Each booking can add its own extras underneath. With neither written, there's nothing to sign.
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;

export default function Briefing({ text, canEdit, onSaved }: { text: string; canEdit: boolean; onSaved: (t: string) => void }) {
  const [form, setForm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (form == null) return;
    setBusy(true);
    try {
      const r = await fetch("/api/crew-pay-rates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ briefing: form }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(d.error ?? "That didn't save"); return; }
      onSaved(d.briefing ?? ""); setForm(null);
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  return (
    <section aria-label="Briefing before clock-in" className="rounded-lg border p-4 space-y-3" style={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-white font-semibold m-0">Briefing before clock-in</h2>
        {canEdit && form == null && <button onClick={() => setForm(text)} className="text-sm text-blue-400 hover:text-blue-300">{text ? "Change" : "Write it"}</button>}
      </div>
      {form == null ? (
        text ? <p className="text-sm text-white whitespace-pre-wrap m-0">{text}</p> : <p className="text-sm m-0" style={muted}>Not written yet. Until it is, crew clock in without a briefing unless their booking has one.</p>
      ) : (
        <div className="space-y-3">
          <textarea aria-label="Standard briefing" value={form} onChange={e => setForm(e.target.value)} rows={8} maxLength={4000} placeholder="e.g. Sign in with the crew chief. Hard hats and steel toe caps on stage during the fit-up. Report any accident or near miss straight away." className="w-full min-w-0 rounded px-2 py-1.5 text-sm text-white border" style={field} />
          <div className="flex gap-3 items-center">
            <button onClick={save} disabled={busy} className="text-white px-3 py-1.5 rounded text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save"}</button>
            <button onClick={() => setForm(null)} className="text-sm" style={muted}>Cancel</button>
          </div>
        </div>
      )}
      <p className="text-xs m-0" style={muted}>Crew read and sign this in the crew app every day before they can clock in, with anything the booking adds for that job. The PM sees who signed, and the words they signed, on Worked times.</p>
    </section>
  );
}
