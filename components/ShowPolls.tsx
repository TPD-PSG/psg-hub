"use client";

// A show's meeting polls (stage 3), on its Meetings tab: every poll for the show, with how many have
// voted and the best or chosen time, and a button to start one with the show already picked.
// Confirming a show's poll puts the meeting in this tab's Meetings list and the show's schedule.
import { useEffect, useState } from "react";
import Link from "next/link";
import { slotText } from "@/lib/meetingPollsCore";

type Row = { id: number; title: string; owner: string; mine: boolean; status: string; invited: number; votes: number; lengthMins: number; when: string | null; whenIs: "chosen" | "best" | null; last: string | null };
const muted = { color: "var(--psg-muted)" };
const TONE: Record<string, [string, string, string]> = { open: ["rgba(251,191,36,0.15)", "#fcd34d", "Voting"], confirmed: ["rgba(52,211,153,0.15)", "#6ee7b7", "Time chosen"], cancelled: ["rgba(148,163,184,0.15)", "#cbd5e1", "Cancelled"] };

/** The Meetings | Polls switch at the top of a show's Meetings tab. */
export function MeetingsSwitch({ view, onChange }: { view: "meetings" | "polls"; onChange: (v: "meetings" | "polls") => void }) {
  return (
    <div role="tablist" aria-label="Meetings or polls" className="flex gap-2 mb-4">
      {([["meetings", "Meetings"], ["polls", "Polls"]] as const).map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => onChange(k)} className="text-sm px-3 py-1.5 rounded-full"
          style={view === k ? { backgroundColor: "var(--psg-blue)", color: "#fff" } : { ...muted, border: "1px solid var(--psg-card-border)" }}>{l}</button>
      ))}
    </div>
  );
}

export default function ShowPolls({ productionId, canCreate }: { productionId: number; canCreate: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/meeting-polls?productionId=${productionId}`).then(async r => {
      const j = await r.json().catch(() => ({}));
      if (r.ok) setRows(j.polls); else setErr(j.error ?? "Couldn't load the polls");
    }).catch(() => setErr("Couldn't load the polls"));
  }, [productionId]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm" style={muted}>Find a time for a meeting about this show. When you pick the time, it&apos;s added to Meetings and the schedule.</p>
        {canCreate && <Link href={`/meeting-polls/new?for=production&production=${productionId}`} className="px-3 py-1.5 rounded text-sm font-medium" style={{ background: "var(--psg-blue)", color: "#fff" }}>+ New poll</Link>}
      </div>
      {err ? <p className="text-sm" style={muted}>{err}</p> : !rows ? <p className="text-sm" style={muted}>Loading…</p> : rows.length === 0 ? (
        <div className="rounded-lg border p-5 text-sm" style={{ borderColor: "var(--psg-card-border)", ...muted }}>No polls for this show yet.</div>
      ) : (
        <div className="rounded-lg border overflow-x-auto" style={{ borderColor: "var(--psg-card-border)" }}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}>
              <th className="px-3 py-2 font-semibold">Poll</th><th className="px-3 py-2 font-semibold">Votes</th><th className="px-3 py-2 font-semibold">When</th><th className="px-3 py-2 font-semibold">Status</th>
            </tr></thead>
            <tbody>
              {rows.map(r => { const t = TONE[r.status] ?? TONE.open; return (
                <tr key={r.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="px-3 py-2.5"><Link href={`/meeting-polls/${r.id}`} className="font-semibold text-white hover:underline">{r.title}</Link><div className="text-xs" style={muted}>{r.mine ? "You're running it" : `Run by ${r.owner}`}</div></td>
                  <td className="px-3 py-2.5 text-white">{r.votes}{r.invited ? <span style={muted}> of {r.invited}</span> : ""}</td>
                  <td className="px-3 py-2.5 text-white">{r.when ? <>{slotText(r.when, r.lengthMins)}{r.whenIs === "best" && <div className="text-xs" style={muted}>best so far</div>}</> : <span style={muted}>No votes yet</span>}</td>
                  <td className="px-3 py-2.5"><span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: t[0], color: t[1] }}>{t[2]}</span></td>
                </tr>); })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
