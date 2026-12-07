"use client";

// Replacing TeamTrack, stage 5d (7 Dec 2026): rate the crew on a booking, 1 to 5 with a note. Everyone
// booked and sent can be rated; rating again changes your rating. Shows the crew chief's ratings too.
// Only people with the Crew permission (and directors) see this; crew chiefs rate in the crew app.
import { useCallback, useEffect, useState } from "react";
import { RATING_LEVELS } from "@/lib/crewRatingCore";

type Rating = { id: number; score: number; label: string; note: string | null; by: string; byChief: boolean; at: string; byKey: string };
type Person = { pickId: number; crewId: number; name: string; role: string; ratings: Rating[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

export default function RateCrew({ planId }: { planId: number }) {
  const [data, setData] = useState<{ people: Person[]; me: string } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [form, setForm] = useState<{ score: number; note: string }>({ score: 0, note: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { fetch(`/api/crew/plans/${planId}/ratings`).then(r => (r.ok ? r.json() : null)).then(d => d && setData(d)).catch(() => {}); }, [planId]);
  useEffect(load, [load]);
  if (!data || !data.people.length) return null; // no one to rate yet, or no Crew permission

  function start(p: Person) {
    const mine = p.ratings.find(r => r.byKey === data!.me);
    setOpen(p.pickId); setError(""); setForm({ score: mine?.score ?? 0, note: mine?.note ?? "" });
  }
  async function save(p: Person) {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/crew/plans/${planId}/ratings`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pickId: p.pickId, ...form }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error ?? "That didn't save");
      else { setData(d); setOpen(null); }
    } catch { setError("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  return (
    <section aria-label="Rate the crew" className="rounded-lg border p-4 space-y-3" style={card}>
      <div>
        <h2 className="text-white font-semibold m-0">Rate the crew</h2>
        <p className="text-xs m-0 mt-1" style={muted}>1 to 5, with a note if it helps. Ratings show on their directory profile and in the picker. Only people with the Crew permission see them; the crew chief rates in the crew app and sees only their own.</p>
      </div>
      <ul className="m-0 p-0 list-none divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
        {data.people.map(p => (
          <li key={p.pickId} className="py-2 space-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm"><span className="text-white font-semibold">{p.name}</span> <span style={muted}>{p.role}</span></span>
              {open !== p.pickId && <button onClick={() => start(p)} className="text-xs text-blue-400 hover:text-blue-300">{p.ratings.some(r => r.byKey === data.me) ? "Change your rating" : "Rate"}</button>}
            </div>
            {p.ratings.map(r => (
              <p key={r.id} className="text-xs m-0" style={muted}><span className="text-yellow-300" aria-label={`${r.score} out of 5`}>{stars(r.score)}</span> {r.label}{r.note ? `: “${r.note}”` : ""} · {r.by}</p>
            ))}
            {open === p.pickId && (
              <div className="space-y-2 pt-1">
                <div role="radiogroup" aria-label={`Rating for ${p.name}`} className="flex flex-wrap gap-1">
                  {RATING_LEVELS.map(l => (
                    <button key={l.score} role="radio" aria-checked={form.score === l.score} onClick={() => setForm({ ...form, score: l.score })}
                      className="px-2 py-1 rounded text-xs border" style={{ borderColor: form.score === l.score ? "#facc15" : "var(--psg-card-border)", color: form.score === l.score ? "#fde047" : "var(--psg-muted)" }}>
                      {l.score} · {l.label}
                    </button>
                  ))}
                </div>
                <input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} maxLength={500} placeholder="A note (optional)" aria-label="Note" className="w-full min-w-0 rounded px-2 py-1 text-sm text-white border" style={field} />
                {error && <p role="alert" className="text-sm text-red-300 m-0">{error}</p>}
                <div className="flex gap-3">
                  <button onClick={() => save(p)} disabled={busy || !form.score} className="px-3 py-1 rounded text-sm text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save rating"}</button>
                  <button onClick={() => setOpen(null)} className="text-sm" style={muted}>Cancel</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
