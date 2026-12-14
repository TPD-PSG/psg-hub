"use client";
// Shows at this venue (14 Dec 2026): ones based here and tour stops here, coming first then past.
import { useEffect, useState } from "react";
import Link from "next/link";
import { fmtDay } from "@/lib/format";
import type { Visit } from "@/lib/venueHistoryCore";

const muted = { color: "var(--psg-muted)" };
const WHEN: Record<Visit["when"], string> = { now: "On now", coming: "Coming", past: "", undated: "No dates" };

export default function VenueShows({ venueId }: { venueId: number }) {
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/venues/${venueId}/history`).then(r => (r.ok ? r.json() : null)).then(j => { if (live) setVisits(Array.isArray(j?.visits) ? j.visits : null); }).catch(() => {}); // not staff, or offline: nothing shown
    return () => { live = false; };
  }, [venueId]);
  if (visits === null) return null;
  const ahead = visits.filter(v => v.when !== "past").reverse(); // soonest first
  const past = visits.filter(v => v.when === "past");
  const shown = [...ahead, ...(all ? past : past.slice(0, 5))];
  return (
    <div aria-label="Shows here">
      <div className="text-xs font-semibold uppercase tracking-widest mb-2" style={muted}>Shows here{visits.length ? ` (${visits.length})` : ""}</div>
      {visits.length === 0 ? <div className="text-sm" style={muted}>No shows here in the Hub yet.</div> : (
        <ul className="space-y-1 text-sm">
          {shown.map(v => (
            <li key={`${v.productionId}-${v.kind}-${v.from}`} className="flex flex-wrap items-baseline gap-x-2">
              <Link href={`/productions/${v.productionId}`} className="text-white hover:underline">{v.name}</Link>
              <span className="text-xs" style={muted}>
                {[v.company, v.kind === "tour" ? "tour stop" : null, v.from ? `${fmtDay(v.from)}${v.to && v.to !== v.from ? ` to ${fmtDay(v.to)}` : ""}` : null].filter(Boolean).join(" · ")}
              </span>
              {WHEN[v.when] && <span className="text-xs px-1.5 rounded" style={{ backgroundColor: v.when === "now" ? "rgba(16,185,129,0.15)" : "rgba(59,130,246,0.15)", color: v.when === "now" ? "#34d399" : "#93c5fd" }}>{WHEN[v.when]}</span>}
            </li>
          ))}
        </ul>
      )}
      {past.length > 5 && <button type="button" onClick={() => setAll(x => !x)} className="text-xs underline mt-1" style={muted}>{all ? "Show fewer" : `Show all ${past.length} past shows`}</button>}
    </div>
  );
}
