"use client";

// Meeting polls (Dec 2026): offer a few times, let people vote, pick the best. This page lists the
// polls I run or am invited to (admins: all), split into open, chosen and old; staff start a new one
// for an internal meeting or for a production. Rules in lib/meetingPollsCore.
import { useEffect, useState } from "react";
import Link from "next/link";
import { slotText } from "@/lib/meetingPollsCore";

type Row = { id: number; title: string; owner: string; mine: boolean; production: { id: number; name: string } | null; status: string; invited: number; votes: number; iVoted: boolean; lengthMins: number;
  when: string | null; whenIs: "chosen" | "best" | null; first: string | null; last: string | null; closesAt: string | null };
export type PollList = { polls: Row[]; canCreate: boolean };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const TONE: Record<string, [string, string, string]> = { open: ["rgba(251,191,36,0.15)", "#fcd34d", "Voting"], confirmed: ["rgba(52,211,153,0.15)", "#6ee7b7", "Time chosen"], cancelled: ["rgba(148,163,184,0.15)", "#cbd5e1", "Cancelled"] };
type Tab = "open" | "confirmed" | "old";

export default function PollsView({ initial }: { initial: PollList | null }) {
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<Tab>("open");
  const [now] = useState(() => Date.now());
  useEffect(() => { if (!initial) fetch("/api/meeting-polls").then(r => r.json()).then(j => "polls" in j && setData(j)).catch(() => {}); }, [initial]);
  if (!data) return <p className="text-sm" style={muted}>Loading…</p>;

  const past = (r: Row) => r.status === "cancelled" || (r.last != null && new Date(r.last).getTime() < now - 86_400_000 && r.status !== "confirmed") || (r.status === "confirmed" && r.when != null && new Date(r.when).getTime() < now - 86_400_000);
  const lists: Record<Tab, Row[]> = {
    open: data.polls.filter(r => r.status === "open" && !past(r)),
    confirmed: data.polls.filter(r => r.status === "confirmed" && !past(r)),
    old: data.polls.filter(past),
  };
  const rows = lists[tab];

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Meeting polls</h1>
          <p className="text-sm mt-1" style={muted}>Offer a few times, send one link, and see which time works for everyone. Votes are deleted 90 days after the meeting.</p>
        </div>
        {data.canCreate && (
          <div className="flex flex-wrap gap-2">
            <Link href="/meeting-polls/new" className="text-sm font-semibold px-3 py-2 rounded-lg" style={{ backgroundColor: "var(--psg-blue)", color: "#fff" }}>New internal meeting</Link>
            <Link href="/meeting-polls/new?for=production" className="text-sm font-semibold px-3 py-2 rounded-lg border text-white" style={card}>New for a production</Link>
            <Link href="/meeting-polls/templates" className="text-sm px-3 py-2 rounded-lg border" style={{ ...card, ...muted }}>Templates</Link>
          </div>
        )}
      </div>

      <div role="tablist" aria-label="Which polls" className="flex flex-wrap gap-2">
        {([["open", "Open"], ["confirmed", "Time chosen"], ["old", "Past and cancelled"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="text-sm px-3 py-1.5 rounded-full"
            style={tab === k ? { backgroundColor: "var(--psg-blue)", color: "#fff" } : { ...muted, border: "1px solid var(--psg-card-border)" }}>
            {l} ({lists[k].length})
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border p-6 text-sm" style={{ ...card, ...muted }}>
          {tab === "open" ? (data.canCreate ? "No open polls. Start one with the buttons above." : "No polls waiting for your vote.") : "Nothing here."}
        </div>
      ) : (
        <div className="rounded-xl border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}>
              <th className="px-4 py-2 font-semibold">Poll</th><th className="px-4 py-2 font-semibold">For</th><th className="px-4 py-2 font-semibold">Votes</th>
              <th className="px-4 py-2 font-semibold">When</th><th className="px-4 py-2 font-semibold">Status</th>
            </tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="px-4 py-3"><Link href={`/meeting-polls/${r.id}`} className="font-semibold text-white hover:underline">{r.title}</Link>
                    <div className="text-xs" style={muted}>{r.mine ? "You're running it" : `Run by ${r.owner}`}{!r.mine && r.status === "open" && !r.iVoted ? " · you haven't voted" : ""}</div></td>
                  <td className="px-4 py-3 text-white">{r.production ? <Link href={`/productions/${r.production.id}`} className="hover:underline">{r.production.name}</Link> : <span style={muted}>Internal</span>}</td>
                  <td className="px-4 py-3 text-white">{r.votes}{r.invited ? <span style={muted}> of {r.invited} invited</span> : ""}</td>
                  <td className="px-4 py-3 text-white">{r.when ? <>{slotText(r.when, r.lengthMins)}{r.whenIs === "best" && <div className="text-xs" style={muted}>best so far</div>}</> : <span style={muted}>{r.first ? "No votes yet" : "—"}</span>}</td>
                  <td className="px-4 py-3"><span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: (TONE[r.status] ?? TONE.open)[0], color: (TONE[r.status] ?? TONE.open)[1] }}>{(TONE[r.status] ?? TONE.open)[2]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
