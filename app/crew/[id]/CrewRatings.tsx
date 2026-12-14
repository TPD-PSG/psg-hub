"use client";

// Replacing TeamTrack, stage 5d (7 Dec 2026): someone's ratings on their directory profile: the
// average, and each with the job, who gave it and the note. Crew permission only (the API says no
// to anyone else, and then this shows nothing).
import { useEffect, useState } from "react";
import Link from "next/link";

type R = { id: string; score: number; label: string; note: string | null; by: string; at: string; job: string; href: string; rebook: string | null };
const REBOOK: Record<string, { label: string; color: string }> = { yes: { label: "Book again", color: "#86efac" }, maybe: { label: "Maybe", color: "#fcd34d" }, no: { label: "Don't book", color: "#fca5a5" } };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;

export default function CrewRatings({ crewId }: { crewId: number }) {
  const [d, setD] = useState<{ avg: number | null; count: number; rebook?: { yes: number; maybe: number; no: number }; list: R[] } | null>(null);
  useEffect(() => { fetch(`/api/crew/${crewId}/ratings`).then(r => (r.ok ? r.json() : null)).then(x => x && setD(x)).catch(() => {}); }, [crewId]);
  if (!d) return null;
  return (
    <section aria-label="Ratings" className="rounded-lg border p-4 space-y-2" style={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-white font-semibold m-0">Ratings</h2>
        {d.avg != null && <span className="text-sm text-yellow-300">★ {d.avg.toFixed(1)} <span style={muted}>from {d.count} rating{d.count === 1 ? "" : "s"}</span></span>}
      </div>
      {d.rebook && d.rebook.yes + d.rebook.maybe + d.rebook.no > 0 && (
        <p className="text-sm m-0">{(["yes", "maybe", "no"] as const).filter(k => d.rebook![k]).map(k => <span key={k} className="mr-3" style={{ color: REBOOK[k].color }}>{REBOOK[k].label}: {d.rebook![k]}</span>)}</p>
      )}
      {d.list.length === 0 ? <p className="text-sm m-0" style={muted}>No ratings yet. The PM and the crew chief rate people after a job, and the team rates crew in a show&apos;s Close-down.</p> : (
        <ul className="m-0 p-0 list-none text-sm space-y-1 max-h-72 overflow-y-auto">
          {d.list.map(r => (
            <li key={r.id}><span className="text-yellow-300">{r.score}</span> <span className="text-white">{r.label}</span>{r.rebook && REBOOK[r.rebook] ? <span style={{ color: REBOOK[r.rebook].color }}> · {REBOOK[r.rebook].label}</span> : null}{r.note ? <span className="text-white">: “{r.note}”</span> : null} <span style={muted}>· <Link href={r.href} className="underline">{r.job}</Link> · {r.by} · {new Date(r.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span></li>
          ))}
        </ul>
      )}
      <p className="text-xs m-0" style={muted}>Only people with the Crew permission see ratings.</p>
    </section>
  );
}
