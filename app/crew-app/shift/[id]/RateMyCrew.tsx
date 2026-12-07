"use client";

// Crew app (stage 5d, 7 Dec 2026): the crew chief rates their crew on the job page, 1 to 5 with a
// note. They see only the ratings they gave; nobody else's.
import { useCallback, useEffect, useState } from "react";
import { crewUi } from "../../CrewAppShell";
import { RATING_LEVELS, ratingLabel } from "@/lib/crewRatingCore";

type Person = { pickId: number; name: string; role: string; mine: { score: number; note: string | null } | null };

export default function RateMyCrew({ pickId }: { pickId: number }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [form, setForm] = useState({ score: 0, note: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { fetch(`/api/crew-app/shifts/${pickId}/ratings`).then(r => (r.ok ? r.json() : null)).then(d => d && setPeople(d.people)).catch(() => {}); }, [pickId]);
  useEffect(load, [load]);
  if (!people || !people.length) return null;

  async function save(p: Person) {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/crew-app/shifts/${pickId}/ratings`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pickId: p.pickId, ...form }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErr(d.error ?? "That didn't save. Try again.");
      else { setPeople(d.people); setOpen(null); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  const pill = (on: boolean): React.CSSProperties => ({ padding: "8px 10px", borderRadius: 8, border: `1px solid ${on ? crewUi.navy : "#c9cdd4"}`, background: on ? crewUi.navy : "#fff", color: on ? "#fff" : "#1a1d21", font: "inherit", fontSize: 14 });

  return (
    <section aria-label="Rate your crew" style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={crewUi.label}>Rate your crew</p>
      <p style={{ margin: 0, fontSize: 14, ...crewUi.muted }}>As crew chief, tell the office how each person did. Only the office sees ratings.</p>
      {people.map(p => (
        <div key={p.pickId} style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid #eceef1", paddingTop: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
            <span><strong>{p.name}</strong> <span style={crewUi.muted}>{p.role}</span></span>
            {open !== p.pickId && <button onClick={() => { setOpen(p.pickId); setErr(null); setForm({ score: p.mine?.score ?? 0, note: p.mine?.note ?? "" }); }} style={{ background: "none", border: "none", padding: 0, font: "inherit", color: crewUi.navy, textDecoration: "underline" }}>{p.mine ? "Change" : "Rate"}</button>}
          </div>
          {p.mine && open !== p.pickId && <span style={{ fontSize: 14, ...crewUi.muted }}>You gave {p.mine.score} · {ratingLabel(p.mine.score)}{p.mine.note ? `: “${p.mine.note}”` : ""}</span>}
          {open === p.pickId && (
            <>
              <div role="radiogroup" aria-label={`Rating for ${p.name}`} style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {RATING_LEVELS.map(l => <button key={l.score} role="radio" aria-checked={form.score === l.score} onClick={() => setForm({ ...form, score: l.score })} style={pill(form.score === l.score)}>{l.score} · {l.label}</button>)}
              </div>
              <input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} maxLength={500} placeholder="A note (optional)" aria-label="Note" style={{ width: "100%", boxSizing: "border-box", padding: 8, borderRadius: 8, border: "1px solid #c9cdd4", font: "inherit" }} />
              {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <button disabled={busy || !form.score} onClick={() => save(p)} style={{ padding: "10px 14px", borderRadius: 8, border: "none", background: crewUi.navy, color: "#fff", font: "inherit", fontWeight: 600, opacity: busy || !form.score ? 0.5 : 1 }}>{busy ? "Saving…" : "Save rating"}</button>
                <button onClick={() => setOpen(null)} style={{ background: "none", border: "none", padding: 0, font: "inherit", ...crewUi.muted }}>Cancel</button>
              </div>
            </>
          )}
        </div>
      ))}
    </section>
  );
}
