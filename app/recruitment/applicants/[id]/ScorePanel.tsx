"use client";

// Scorecards (build plan stage 4, 10 Dec 2026): score each heading 1–5, an overall score and whether
// you'd hire. You see other people's scores only once you've sent your own.
import { useState } from "react";
import type { RecApplicantFull } from "@/lib/recruitmentRecord";
import { Btn, Panel, field, fieldStyle, muted } from "../../recUi";

type P = { a: RecApplicantFull; busy: boolean; act: (b: Record<string, unknown>) => Promise<boolean> };
type Card = NonNullable<RecApplicantFull["scores"][number]["mine"]>;

function Dots({ value, onChange, label }: { value: number; onChange?: (n: number) => void; label: string }) {
  return (
    <span role={onChange ? "radiogroup" : undefined} aria-label={label} className="inline-flex gap-1">
      {[1, 2, 3, 4, 5].map(n => onChange ? (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n}`} onClick={() => onChange(n)}
          className="w-7 h-7 text-xs font-bold border" style={value >= n ? { background: "#C9D2F0", color: "#000C3B", borderColor: "#C9D2F0" } : { color: "var(--psg-muted)", borderColor: "var(--psg-card-border)" }}>{n}</button>
      ) : <span key={n} className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: value >= n ? "#C9D2F0" : "rgba(255,255,255,0.12)" }} />)}
    </span>
  );
}

function Shown({ c, rec }: { c: Card; rec: Record<string, string> }) {
  return (
    <div className="border-t pt-2 mt-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
      <div className="flex flex-wrap justify-between gap-2"><span className="text-white font-semibold">{c.mine ? "You" : c.who}</span><span style={muted}>{c.overall}/5 · {rec[c.recommend] ?? c.recommend}</span></div>
      <ul className="m-0 p-0 list-none mt-1 space-y-0.5">{c.ratings.map(r => <li key={r.c} className="flex justify-between gap-2 text-xs"><span style={muted}>{r.c}</span><Dots value={r.s} label={r.c} /></li>)}</ul>
      {c.note && <p className="text-xs m-0 mt-1 text-white whitespace-pre-wrap">{c.note}</p>}
    </div>
  );
}

export default function ScorePanel({ a, busy, act }: P) {
  const here = a.scores.find(s => s.stage === a.stage);
  const mine = here?.mine ?? null;
  const [open, setOpen] = useState(false);
  const [ratings, setRatings] = useState<Record<string, number>>(() => Object.fromEntries((mine?.ratings ?? []).map(r => [r.c, r.s])));
  const [overall, setOverall] = useState(mine?.overall ?? 0);
  const [recommend, setRecommend] = useState(mine?.recommend ?? "");
  const [note, setNote] = useState(mine?.note ?? "");
  const ready = a.job.criteria.every(c => ratings[c]) && overall && recommend;
  const send = async () => {
    if (await act({ action: "score", stage: a.stage, ratings: a.job.criteria.map(c => ({ c, s: ratings[c] })), overall, recommend, note })) setOpen(false);
  };
  return (
    <Panel title="Scorecards" note="Score on your own first: you'll see everyone else's once you've sent yours."
      actions={!open && a.status !== "disqualified" ? <Btn onClick={() => setOpen(true)}>{mine ? "Change my scorecard" : `Add my scorecard (${a.stageLabel})`}</Btn> : undefined}>
      {open && (
        <div className="space-y-2 rounded-lg border p-3 mb-2" style={{ borderColor: "var(--psg-card-border)" }}>
          {a.job.criteria.map(c => <div key={c} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="text-white">{c}</span><Dots label={c} value={ratings[c] ?? 0} onChange={n => setRatings({ ...ratings, [c]: n })} /></div>)}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm border-t pt-2" style={{ borderColor: "var(--psg-card-border)" }}><span className="text-white font-semibold">Overall</span><Dots label="Overall" value={overall} onChange={setOverall} /></div>
          <div className="flex flex-wrap gap-3 text-sm text-white" role="radiogroup" aria-label="Would you hire them?">
            {Object.entries(a.recommend).map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="radio" name="recommend" checked={recommend === k} onChange={() => setRecommend(k)} />{l}</label>)}
          </div>
          <textarea aria-label="Notes" placeholder="Notes (optional)" className={field} style={{ ...fieldStyle, minHeight: 70 }} value={note} maxLength={4000} onChange={e => setNote(e.target.value)} />
          <div className="flex gap-2"><Btn kind="primary" onClick={send} disabled={busy || !ready}>Send scorecard</Btn><Btn onClick={() => setOpen(false)}>Cancel</Btn></div>
        </div>
      )}
      {!a.scores.length && !open && <p className="text-sm m-0" style={muted}>No scorecards yet.</p>}
      {a.scores.map(s => (
        <div key={s.stage} className="mb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider m-0" style={{ color: "#C9D2F0" }}>{s.label} · {s.count} {s.count === 1 ? "scorecard" : "scorecards"}</h3>
          {s.mine && <Shown c={s.mine} rec={a.recommend} />}
          {s.others ? s.others.map(c => <Shown key={c.id} c={c} rec={a.recommend} />) : s.count > (s.mine ? 1 : 0) && <p className="text-xs m-0 mt-1" style={muted}>{s.count} sent. Add yours to see them.</p>}
        </div>
      ))}
    </Panel>
  );
}
