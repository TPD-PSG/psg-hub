"use client";
// Venue directory part 3 (6 Dec 2026): Venues › Suggestions. Changes to the venue directory sent from x-over,
// Night Run and Stagecycle by people who aren't PSG staff wait here for PSG staff to approve or turn down.

import { useEffect, useState } from "react";

type Line = { part: string; label: string; from: string | null; to: string | null };
type Suggestion = {
  id: number; status: string; venueId: number | null; venue: string; isNew: boolean; app: string;
  by: string; byEmail: string | null; company: string | null; at: string; decidedAt: string | null; decidedBy: string | null; note: string | null;
  lines: Line[];
};

const muted = { color: "var(--psg-muted)" };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Opens with the waiting count; onChanged lets the Venues page reload after an approval. */
export default function VenueSuggestions({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [data, setData] = useState<{ pending: Suggestion[]; recent: Suggestion[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<Record<number, string>>({});
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    fetch("/api/venues/suggestions").then(async r => {
      const j = await r.json().catch(() => null);
      if (!live) return;
      if (r.ok) setData(j); else setFailed(j?.error ?? "Couldn't load the suggestions.");
    }).catch(() => { if (live) setFailed("Couldn't load the suggestions."); });
    return () => { live = false; };
  }, [version]);

  async function decide(s: Suggestion, approve: boolean) {
    setBusy(s.id); setError(e => ({ ...e, [s.id]: "" }));
    const r = await fetch(`/api/venues/suggestions/${s.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ approve, note: notes[s.id] ?? null }) }).catch(() => null);
    setBusy(null);
    if (!r?.ok) {
      const j = r ? await r.json().catch(() => null) : null;
      setError(e => ({ ...e, [s.id]: j?.error ?? "Couldn't save. Try again." }));
      if (r?.status === 409) setVersion(v => v + 1);
      return;
    }
    setVersion(v => v + 1);
    if (approve) onChanged();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto" style={{ backgroundColor: "rgba(0,0,0,0.7)" }} role="dialog" aria-label="Venue suggestions">
      <div className="w-full max-w-3xl rounded-xl shadow-2xl my-8" style={{ backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)" }}>
        <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
          <div>
            <h2 className="font-semibold">Venue suggestions</h2>
            <p className="text-xs mt-0.5" style={muted}>Changes sent from x-over, Night Run and Stagecycle by people outside PSG. Nothing changes in the directory until you approve it.</p>
          </div>
          <button onClick={onClose} className="text-xl leading-none" style={muted} aria-label="Close">×</button>
        </div>
        <div className="p-4 space-y-4">
          {failed ? <div className="text-sm" style={{ color: "#f87171" }}>{failed}</div>
            : !data ? <div className="text-sm" style={muted}>Loading…</div>
            : data.pending.length === 0 ? <div className="text-sm" style={muted}>Nothing waiting.</div>
            : data.pending.map(s => (
              <div key={s.id} className="rounded-lg p-3 space-y-2" style={{ backgroundColor: "rgba(255,255,255,0.04)", border: "1px solid var(--psg-card-border)" }}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-medium">{s.isNew ? <span className="text-xs mr-2 px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(59,130,246,0.15)", color: "var(--psg-blue)" }}>New venue</span> : null}{s.venue}</div>
                  <div className="text-xs" style={muted}>{s.by}{s.company ? `, ${s.company}` : ""} · {s.app} · {day(s.at)}</div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-xs text-left" style={muted}><th className="py-1 pr-2 font-medium">What</th><th className="pr-2 font-medium">Now</th><th className="font-medium">Suggested</th></tr></thead>
                    <tbody>
                      {s.lines.map((l, i) => (
                        <tr key={i} className="border-t align-top" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                          <td className="py-1 pr-2"><span className="text-xs" style={muted}>{l.part} › </span>{l.label}</td>
                          <td className="py-1 pr-2 whitespace-pre-wrap" style={muted}>{l.from ?? "—"}</td>
                          <td className="py-1 whitespace-pre-wrap">{l.to ?? <span style={muted}>(cleared)</span>}</td>
                        </tr>
                      ))}
                      {s.lines.length === 0 && <tr><td colSpan={3} className="py-1 text-xs" style={muted}>No difference from what the directory has now.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input aria-label="Note back to the person (optional)" placeholder="Note back to them (optional)" value={notes[s.id] ?? ""} onChange={e => setNotes(n => ({ ...n, [s.id]: e.target.value }))}
                    className="flex-1 min-w-48 rounded px-2 py-1.5 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} />
                  <button disabled={busy === s.id} onClick={() => decide(s, true)} className="text-xs px-3 py-1.5 rounded font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Approve</button>
                  <button disabled={busy === s.id} onClick={() => decide(s, false)} className="text-xs px-3 py-1.5 rounded disabled:opacity-50" style={{ ...muted, backgroundColor: "rgba(255,255,255,0.05)" }}>Turn down</button>
                </div>
                {error[s.id] && <div className="text-xs" style={{ color: "#f87171" }}>{error[s.id]}</div>}
              </div>
            ))}
          {data && data.recent.length > 0 && (
            <details>
              <summary className="text-xs cursor-pointer" style={muted}>Recently decided and direct changes ({data.recent.length})</summary>
              <div className="mt-2 space-y-1">
                {data.recent.map(s => (
                  <div key={s.id} className="text-xs flex flex-wrap gap-x-2" style={muted}>
                    <span className="text-white">{s.venue}</span>
                    <span>{s.status === "applied" ? "changed directly" : s.status === "approved" ? "approved" : "turned down"}{s.decidedBy ? ` by ${s.decidedBy}` : ""}</span>
                    <span>· {s.by}{s.company ? `, ${s.company}` : ""} · {s.app} · {day(s.decidedAt ?? s.at)}</span>
                    {s.note && <span>· “{s.note}”</span>}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
