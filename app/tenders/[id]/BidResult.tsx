"use client";

// Result (build brief, stage 6): how the bid ended, our score against the winner's, where our price
// ranked, the buyer's feedback, and the mark for each answer. Marks feed the library's average
// scores. A won tender becomes a BD deal. Directors, BD and the bid lead record it; the team reads it.
import { useState } from "react";
import Link from "next/link";
import { Handshake } from "lucide-react";
import { Chip, StatTile } from "@/components/nl";
import { alertDialog } from "@/components/Dialogs";
import { OUTCOME_LABEL } from "@/lib/tendersCore";
import { scoreTone } from "@/lib/tenderResultsCore";
import { Field, inp } from "../tenderUi";
import type { TenderDetail } from "./TenderView";
import type { ResultData } from "@/lib/tenderResults";

export type { ResultData };
const muted = { color: "var(--nl-text-muted)" } as const;
const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const day = (iso: string | Date | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "");

const OFFLINE = "Couldn't reach the Hub. Check your connection and try again.";

export default function BidResult({ t, initial, setOutcome }: { t: TenderDetail; initial: ResultData; setOutcome: (outcome: string) => Promise<boolean> }) {
  const [data, setData] = useState(initial);
  const [form, setForm] = useState(() => ({ ourScore: str(initial.ourScore), winnerScore: str(initial.winnerScore), priceRank: str(initial.priceRank), bidders: str(initial.bidders), feedback: initial.feedback ?? "" }));
  const [scores, setScores] = useState(() => Object.fromEntries(initial.questions.map(q => [q.id, { score: str(q.score), scoreNote: q.scoreNote ?? "" }])));
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const base = `/api/tenders/${t.id}/result`;
  const hasResult = !!t.outcome;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy("save"); setNote(null);
    let res: Response;
    try {
      res = await fetch(base, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, scores: Object.entries(scores).map(([id, s]) => ({ id: Number(id), ...s })) }) });
    } catch {
      setBusy(null);
      return void alertDialog(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { void alertDialog(d.error ?? "That didn't save"); return; }
    setData(d);
    setNote("Saved. The library's scores are up to date.");
  }

  async function makeDeal() {
    setBusy("deal");
    let res: Response;
    try {
      res = await fetch(`${base}/deal`, { method: "POST" });
    } catch {
      setBusy(null);
      return void alertDialog(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { void alertDialog(d.error ?? "Couldn't make the deal"); return; }
    setData(d);
    setNote(d.clientMatched ? "Deal made, linked to the buyer's client record." : "Deal made. The buyer isn't a client in BD yet: add them on the deal.");
  }

  if (!hasResult) {
    return (
      <div className="nl-panel flex flex-col gap-3 p-5">
        <h2 className="m-0 text-base font-bold">No result yet</h2>
        <p className="m-0 text-sm" style={muted}>When the buyer tells us, record how it ended. Then add the scores and feedback here: they show which answers score well.</p>
        {t.full ? (
          <div className="flex flex-wrap gap-2">
            {(["won", "lost", "withdrawn"] as const).map(o => (
              <button key={o} type="button" className={`nl-btn ${o === "won" ? "nl-btn-primary" : "nl-btn-outline"}`} disabled={!!busy}
                onClick={async () => { setBusy(o); try { await setOutcome(o); } catch { void alertDialog(OFFLINE); } finally { setBusy(null); } }}>{OUTCOME_LABEL[o]}</button>
            ))}
          </div>
        ) : <p className="m-0 text-sm" style={muted}>Directors and BD record the result.</p>}
      </div>
    );
  }

  const edit = data.canEdit && t.outcome !== "nogo";
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={t.outcome === "won" ? "good" : t.outcome === "lost" ? "bad" : undefined}>{OUTCOME_LABEL[t.outcome ?? ""] ?? "Result"}</Chip>
        {data.resultAt && <span className="text-sm" style={muted}>{day(data.resultAt)}</span>}
        {t.outcome === "won" && t.full && (data.opportunity
          ? <Link href={`/bd?deal=${data.opportunity.id}`} className="nl-btn nl-btn-outline ml-auto"><Handshake size={16} aria-hidden="true" />Open the BD deal</Link>
          : <button type="button" className="nl-btn nl-btn-primary ml-auto" onClick={makeDeal} disabled={!!busy}><Handshake size={16} aria-hidden="true" />{busy === "deal" ? "Making it…" : "Make it a BD deal"}</button>)}
        {t.outcome === "won" && !t.full && data.opportunity && <span className="ml-auto text-sm" style={muted}>A BD deal has been made from it.</span>}
      </div>
      {note && <p role="status" className="m-0 text-sm" style={muted}>{note}</p>}

      {t.outcome === "nogo" ? (
        <div className="nl-panel p-4 text-sm">We decided not to bid{data.decisionReason ? `: ${data.decisionReason}` : "."}</div>
      ) : (
        <>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
            <StatTile label="Our score" value={data.ourScore == null ? "–" : `${data.ourScore}%`} tone={scoreTone(data.ourScore)} line={data.weightedScore != null ? `answers add up to ${data.weightedScore}%` : undefined} />
            <StatTile label="Winner's score" value={data.winnerScore == null ? "–" : `${data.winnerScore}%`} line={data.ourScore != null && data.winnerScore != null ? (data.winnerScore > data.ourScore ? `${Math.round((data.winnerScore - data.ourScore) * 10) / 10} points behind` : "we were top") : undefined} />
            <StatTile label="Our price" value={data.priceRank == null ? "–" : `${ordinal(data.priceRank)}`} line={data.bidders ? `of ${data.bidders} bidders (1st = cheapest)` : "1st = cheapest"} />
          </div>

          <form onSubmit={save} className="flex flex-col gap-4">
            {edit && (
              <section className="nl-panel flex flex-col gap-3 p-4" aria-label="Scores">
                <h2 className="m-0 text-base font-bold">Scores and feedback</h2>
                <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
                  <Field label="Our score %"><input style={inp} inputMode="decimal" value={form.ourScore} onChange={set("ourScore")} /></Field>
                  <Field label="Winner's score %"><input style={inp} inputMode="decimal" value={form.winnerScore} onChange={set("winnerScore")} /></Field>
                  <Field label="Our price ranked"><input style={inp} inputMode="numeric" value={form.priceRank} onChange={set("priceRank")} placeholder="1 = cheapest" /></Field>
                  <Field label="Bidders"><input style={inp} inputMode="numeric" value={form.bidders} onChange={set("bidders")} /></Field>
                </div>
                <Field label="The buyer's feedback"><textarea style={{ ...inp, minHeight: 110, resize: "vertical", lineHeight: 1.5 }} value={form.feedback} onChange={set("feedback")} placeholder="Paste what the buyer sent" /></Field>
              </section>
            )}
            {!edit && data.feedback && (
              <section className="nl-panel flex flex-col gap-2 p-4" aria-label="Feedback">
                <h2 className="m-0 text-base font-bold">The buyer&apos;s feedback</h2>
                <p className="m-0 text-sm" style={{ whiteSpace: "pre-wrap" }}>{data.feedback}</p>
              </section>
            )}

            <section className="nl-panel flex flex-col" aria-label="Marks for each answer">
              <div className="flex flex-col gap-1 p-4 pb-2">
                <h2 className="m-0 text-base font-bold">Marks for each answer</h2>
                <p className="m-0 text-xs" style={muted}>As a % of the marks available. Each library answer&apos;s average score comes from the answers it went into.</p>
              </div>
              {data.questions.length ? data.questions.map(q => {
                const s = scores[q.id] ?? { score: "", scoreNote: "" };
                return (
                  <div key={q.id} className="grid items-start gap-x-4 gap-y-2 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_120px_minmax(0,260px)]" style={{ borderTop: "1px solid var(--nl-border)" }}>
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="text-sm"><strong>{q.number}</strong> {q.wording.length > 180 ? `${q.wording.slice(0, 180)}…` : q.wording}</span>
                      <span className="text-xs" style={muted}>
                        {q.weighting != null ? `${q.weighting}% of the score` : "No weighting"}
                        {q.library.length ? ` · from the library: ${q.library.map(l => `${l.title}${l.avgScore != null ? ` (avg ${l.avgScore}%)` : ""}`).join(", ")}` : ""}
                      </span>
                    </div>
                    {edit ? (
                      <>
                        <label className="flex flex-col gap-1"><span className="nl-caps">Mark %</span><input style={inp} inputMode="decimal" value={s.score} aria-label={`Mark for question ${q.number}`} onChange={e => setScores(x => ({ ...x, [q.id]: { ...s, score: e.target.value } }))} /></label>
                        <label className="flex flex-col gap-1"><span className="nl-caps">What they said</span><input style={inp} value={s.scoreNote} aria-label={`Buyer's comment on question ${q.number}`} onChange={e => setScores(x => ({ ...x, [q.id]: { ...s, scoreNote: e.target.value } }))} /></label>
                      </>
                    ) : (
                      <>
                        <span>{q.score != null ? <Chip tone={scoreTone(q.score)}>{q.score}%</Chip> : <span className="text-sm" style={muted}>No mark</span>}</span>
                        <span className="text-sm" style={muted}>{q.scoreNote ?? ""}</span>
                      </>
                    )}
                  </div>
                );
              }) : <p className="m-0 px-4 pb-4 text-sm" style={muted}>This bid has no questions.</p>}
            </section>

            {edit && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className="nl-btn nl-btn-primary" disabled={!!busy}>{busy === "save" ? "Saving…" : "Save the result"}</button>
              </div>
            )}
          </form>
        </>
      )}
    </div>
  );
}

function ordinal(n: number) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
}
