"use client";

// Replacing TeamTrack, stage 5b (7 Dec 2026): safe-working rules as settings. The longest day and the
// rest between shifts warn on bookings (they never block); the unpaid break comes off hourly crew's paid
// hours on shifts over the limit (a split shift's gap is its break). Toby: 14-hour day, 11 hours' rest,
// an unpaid hour's break on shifts over 5 hours.
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";

export type SafeRules = { maxDay: number; minRest: number; breakAfter: number; breakMinutes: number };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const FIELDS: [keyof SafeRules, string, string][] = [
  ["maxDay", "Longest day (hours)", "Bookings warn over this"],
  ["minRest", "Rest between shifts (hours)", "Bookings warn under this"],
  ["breakAfter", "Break after (hours)", "A shift longer than this has a break"],
  ["breakMinutes", "Unpaid break (minutes)", "Comes off hourly crew's paid hours"],
];

export default function SafeWorking({ safe, canEdit, onSaved }: { safe: SafeRules; canEdit: boolean; onSaved: (s: SafeRules) => void }) {
  const [form, setForm] = useState<Record<keyof SafeRules, string> | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!form) return;
    setBusy(true);
    try {
      const r = await fetch("/api/crew-pay-rates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ safe: form }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(d.error ?? "That didn't save"); return; }
      onSaved(d.safe); setForm(null);
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  const hrs = (n: number) => `${n} hour${n === 1 ? "" : "s"}`;
  return (
    <section aria-label="Safe working" className="rounded-lg border p-4 space-y-3" style={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-white font-semibold m-0">Safe working</h2>
        {canEdit && !form && <button onClick={() => setForm({ maxDay: String(safe.maxDay), minRest: String(safe.minRest), breakAfter: String(safe.breakAfter), breakMinutes: String(safe.breakMinutes) })} className="text-sm text-blue-400 hover:text-blue-300">Change</button>}
      </div>
      {!form ? (
        <ul className="text-sm text-white m-0 pl-5 space-y-1">
          <li>Longest day: <strong>{hrs(safe.maxDay)}</strong> <span style={muted}>(bookings warn over this)</span></li>
          <li>Rest between shifts: <strong>{hrs(safe.minRest)}</strong> <span style={muted}>(bookings warn under this)</span></li>
          <li>Break: <strong>{safe.breakMinutes ? `${safe.breakMinutes} minutes unpaid` : "none"}</strong> on shifts over <strong>{hrs(safe.breakAfter)}</strong> <span style={muted}>(comes off hourly crew&apos;s paid hours; a split shift&apos;s gap is its break)</span></li>
        </ul>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {FIELDS.map(([k, label, hint]) => (
              <label key={k} className="block text-xs min-w-0" style={muted}>{label}
                <input aria-label={label} value={form[k]} inputMode="decimal" onChange={e => setForm({ ...form, [k]: e.target.value })} className="w-full min-w-0 rounded px-2 py-1.5 text-sm text-white border" style={field} />
                <span className="block mt-0.5">{hint}</span>
              </label>
            ))}
          </div>
          <div className="flex gap-3 items-center">
            <button onClick={save} disabled={busy} className="text-white px-3 py-1.5 rounded text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save"}</button>
            <button onClick={() => setForm(null)} className="text-sm" style={muted}>Cancel</button>
          </div>
        </div>
      )}
      <p className="text-xs m-0" style={muted}>Warnings never stop a booking. Changing the break changes what&apos;s worked out from now on; self-bills already made don&apos;t change.</p>
    </section>
  );
}
