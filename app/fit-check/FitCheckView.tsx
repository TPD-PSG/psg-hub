"use client";
// Quick venue fit check: a show box, a venue box and the result, flagged. Nothing is saved.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FitBadge, FitLines, NotesBadge, NotesList, type FitResult } from "../productions/[id]/tabs/FitCheck";

type Show = { id: number; name: string; isTour?: boolean };
type Venue = { id: number; name: string; city: string | null };
type Answer = { hasNeeds: boolean; venue: FitResult & { id: number; name: string } };

const muted = { color: "var(--psg-muted)" };
const box = "w-full px-3 py-2.5 rounded border text-sm text-white";
const boxStyle = { backgroundColor: "var(--psg-card)", borderColor: "var(--psg-card-border)" };

export default function FitCheckView() {
  const [shows, setShows] = useState<Show[] | null>(null);
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [showId, setShowId] = useState("");
  const [venueId, setVenueId] = useState("");
  const [venueSearch, setVenueSearch] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    fetch("/api/productions?slim=1").then(r => (r.ok ? r.json() : [])).then(d => setShows(Array.isArray(d) ? d : [])).catch(() => setShows([]));
    fetch("/api/venues?list=1").then(r => (r.ok ? r.json() : [])).then(d => setVenues(Array.isArray(d) ? d : [])).catch(() => setVenues([]));
  }, []);

  // Checked when the show or venue changes (in the handlers, not an effect); a later pick wins
  const latest = useRef(0);
  function check(show: string, venue: string) {
    const n = ++latest.current;
    setAnswer(null); setError(null);
    if (!show || !venue) { setChecking(false); return; }
    setChecking(true);
    fetch(`/api/productions/${show}/fit-check?venueId=${encodeURIComponent(venue)}`)
      .then(async r => { const j = await r.json().catch(() => null); if (!r.ok) throw new Error(j?.error || "Couldn't check that venue"); return j as Answer; })
      .then(j => { if (n === latest.current) setAnswer(j); })
      .catch(e => { if (n === latest.current) setError(e.message); })
      .finally(() => { if (n === latest.current) setChecking(false); });
  }

  const q = venueSearch.trim().toLowerCase();
  const matches = (venues ?? []).filter(v => !q || `${v.name} ${v.city ?? ""}`.toLowerCase().includes(q)).slice(0, 30);
  const picked = venues?.find(v => String(v.id) === venueId);
  const fit = answer?.venue;
  const problems = fit ? fit.lines.filter(l => l.result !== "pass") : [];

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Fit check</h1>
        <p className="text-sm mt-0.5" style={muted}>Pick a show and a venue to see whether the show fits. Nothing is saved or added to the tour.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="fc-show" className="block text-xs mb-1" style={muted}>Show</label>
          <select id="fc-show" className={box} style={boxStyle} value={showId} onChange={e => { setShowId(e.target.value); check(e.target.value, venueId); }} disabled={!shows}>
            <option value="">{shows ? "Pick a show" : "Loading…"}</option>
            {(shows ?? []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="fc-venue" className="block text-xs mb-1" style={muted}>Venue</label>
          <input id="fc-venue" className={box} style={boxStyle} placeholder={venues ? "Type a venue or town" : "Loading…"} autoComplete="off"
            value={venueSearch} onChange={e => { setVenueSearch(e.target.value); if (venueId) { setVenueId(""); check(showId, ""); } }} />
          {!venueId && q && (
            <div className="mt-1 max-h-60 overflow-y-auto rounded border" style={boxStyle}>
              {matches.map(v => (
                <button key={v.id} type="button" className="block w-full text-left px-3 py-2 text-sm text-white hover:bg-white/5"
                  onClick={() => { setVenueId(String(v.id)); check(showId, String(v.id)); setVenueSearch(`${v.name}${v.city ? " · " + v.city : ""}`); }}>
                  {v.name}{v.city ? <span style={muted}> · {v.city}</span> : null}
                </button>
              ))}
              {!matches.length && <p className="px-3 py-2 text-xs" style={muted}>No venues match</p>}
            </div>
          )}
        </div>
      </div>

      {checking && <p className="text-sm" style={muted}>Checking…</p>}
      {error && <p className="text-sm" style={{ color: "#f87171" }} role="alert">{error}</p>}

      {fit && !checking && (
        <section className="rounded-lg border p-4 space-y-3" style={boxStyle} role="status" aria-live="polite">
          <h2 className="text-base font-semibold text-white">{shows?.find(s => String(s.id) === showId)?.name} at {picked?.name ?? fit.name}</h2>
          {!answer.hasNeeds || fit.result === "none" ? (
            <p className="text-sm" style={muted}>
              This show&apos;s sizes aren&apos;t filled in yet, so there&apos;s nothing to check.{" "}
              <Link href={`/productions/${showId}?section=${shows?.find(s => String(s.id) === showId)?.isTour ? "tour" : "rider"}`} className="underline text-white">Add them on the show</Link> under &quot;What this show needs from a venue&quot;.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <FitBadge fit={fit} />
                <NotesBadge count={fit.notes?.length ?? 0} />
              </div>
              {problems.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium" style={muted}>Flags</p>
                  <FitLines fit={{ ...fit, lines: problems }} />
                </div>
              )}
              {fit.lines.some(l => l.result === "pass") && (
                <details>
                  <summary className="text-xs cursor-pointer" style={muted}>Sizes that fit ({fit.counts.pass})</summary>
                  <div className="mt-2"><FitLines fit={{ ...fit, lines: fit.lines.filter(l => l.result === "pass") }} /></div>
                </details>
              )}
            </>
          )}
          {!!fit.notes?.length && (
            <div className="space-y-1">
              <p className="text-xs font-medium" style={muted}>Known problems at this venue</p>
              <NotesList notes={fit.notes} />
            </div>
          )}
          {fit.counts?.unknown > 0 && (
            <p className="text-xs" style={muted}>&quot;Not known&quot; means the venue&apos;s details don&apos;t have that size yet: check with the venue, or add it on <Link href="/venues" className="underline">Venues</Link>.</p>
          )}
        </section>
      )}
    </div>
  );
}
