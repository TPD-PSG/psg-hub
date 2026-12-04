"use client";

// Results (build brief, stage 6). Won and lost: every bid with a result, our score against the
// winner's, where our price ranked, and the 12-month figures. Feedback: what buyers said, the
// answers that scored lowest, and (directors and BD) the library answers by average score.
import Link from "next/link";
import { Chip, EmptyState, StatTile } from "@/components/nl";
import { OUTCOME_LABEL, shortMoney } from "@/lib/tendersCore";
import { scoreTone } from "@/lib/tenderResultsCore";
import { TOPIC_LABEL } from "@/lib/tenderLibraryCore";
import type { ResultsOverview } from "@/lib/tenderResults";

export type { ResultsOverview };
const muted = { color: "var(--nl-text-muted)" } as const;
const day = (iso: string | Date | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "—");
const tone = (o: string | null) => (o === "won" ? "good" : o === "lost" ? "bad" : undefined);

export default function ResultsView({ data, tab }: { data: ResultsOverview; tab: "results" | "feedback" }) {
  const s = data.stats;
  return (
    <div className="flex flex-col gap-5">
      {/* Phones and the classic look: the two tabs (the new look's menu shows them on desktop) */}
      <style>{`:root[data-new-look] .results-tabs { display: none; } @media (max-width: 899px) { :root[data-new-look] .results-tabs { display: flex; } }`}</style>
      <nav aria-label="Results" className="results-tabs flex flex-wrap gap-2">
        <Link href="/tenders/results" aria-current={tab === "results" ? "page" : undefined} className={`nl-btn ${tab === "results" ? "nl-btn-primary" : "nl-btn-outline"}`}>Won and lost</Link>
        <Link href="/tenders/results?tab=feedback" aria-current={tab === "feedback" ? "page" : undefined} className={`nl-btn ${tab === "feedback" ? "nl-btn-primary" : "nl-btn-outline"}`}>Feedback</Link>
      </nav>
      <div className="flex flex-col gap-1">
        <h1 className="m-0" style={{ fontSize: 28, fontWeight: 800 }}>{tab === "results" ? "Won and lost" : "Feedback"}</h1>
        <p className="m-0 text-sm" style={muted}>{tab === "results" ? "Every bid with a result. Record scores and feedback on the bid's Result page." : "What buyers said, and which answers score well, so the best ones get reused."}</p>
      </div>
      {tab === "results" ? <WonLost data={data} s={s} /> : <Feedback data={data} />}
    </div>
  );
}

function WonLost({ data, s }: { data: ResultsOverview; s: ResultsOverview["stats"] }) {
  return (
    <>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <StatTile label="Win rate" value={s.winRate == null ? "–" : `${s.winRate}%`} line={`last 12 months · ${s.won} won, ${s.lost} lost`} />
        <StatTile label="Value won" value={shortMoney(s.valueWon) || "£0"} line="last 12 months · excludes frameworks" tone={s.valueWon ? "good" : undefined} />
        <StatTile label="Behind the winner" value={s.avgGap == null ? "–" : `${s.avgGap} pts`} line="on average, when we lost" />
        <StatTile label="Not bid" value={s.nogo + s.withdrawn} line={`${s.nogo} no-go, ${s.withdrawn} withdrawn`} />
      </div>
      {data.tenders.length ? (
        <div className="nl-panel" style={{ overflowX: "auto" }}>
          <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 720 }}>
            <thead>
              <tr className="nl-caps" style={{ textAlign: "left" }}>
                {["Tender", "Result", "Value", "Our score", "Winner", "Our price", ""].map(h => <th key={h} scope="col" style={{ padding: "10px 12px", fontWeight: 700 }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.tenders.map(t => (
                <tr key={t.id} style={{ borderTop: "1px solid var(--nl-border)" }}>
                  <td style={{ padding: "10px 12px" }}>
                    <Link href={`/tenders/${t.id}?section=result`} className="font-semibold" style={{ color: "var(--nl-text)" }}>{t.title}</Link>
                    <div className="text-xs" style={muted}>{[t.buyer, day(t.resultAt)].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td style={{ padding: "10px 12px" }}><Chip tone={tone(t.outcome)}>{OUTCOME_LABEL[t.outcome ?? ""] ?? "Result"}</Chip></td>
                  <td style={{ padding: "10px 12px" }}>{shortMoney(t.value) || "—"}{t.framework ? <span className="text-xs" style={muted}> framework</span> : null}</td>
                  <td style={{ padding: "10px 12px" }}>{t.ourScore != null ? <Chip tone={scoreTone(t.ourScore)}>{t.ourScore}%</Chip> : "—"}</td>
                  <td style={{ padding: "10px 12px" }}>{t.winnerScore != null ? `${t.winnerScore}%` : "—"}</td>
                  <td style={{ padding: "10px 12px" }}>{t.priceRank != null ? `${t.priceRank}${t.bidders ? ` of ${t.bidders}` : ""}` : "—"}</td>
                  <td style={{ padding: "10px 12px", whiteSpace: "nowrap" }} className="text-xs">
                    {t.outcome === "nogo" ? <span style={muted}>{t.decisionReason ?? ""}</span>
                      : t.opportunityId && data.full ? <Link href={`/bd?deal=${t.opportunityId}`} className="underline" style={{ color: "var(--nl-text)" }}>BD deal</Link>
                      : t.feedback ? <span style={muted}>Feedback in</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="nl-panel"><EmptyState title="No results yet" line="When a bid ends, mark it Won, Lost or Withdrawn on the board or its Result page." /></div>}
    </>
  );
}

function Feedback({ data }: { data: ResultsOverview }) {
  const withFeedback = data.tenders.filter(t => t.feedback);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="nl-panel flex flex-col" aria-label="What buyers said">
        <h2 className="m-0 p-4 pb-2 text-base font-bold">What buyers said</h2>
        {withFeedback.length ? withFeedback.map(t => (
          <article key={t.id} className="flex flex-col gap-1 px-4 py-3" style={{ borderTop: "1px solid var(--nl-border)" }}>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/tenders/${t.id}?section=result`} className="font-semibold text-sm" style={{ color: "var(--nl-text)" }}>{t.title}</Link>
              <Chip tone={tone(t.outcome)}>{OUTCOME_LABEL[t.outcome ?? ""] ?? "Result"}</Chip>
            </div>
            <p className="m-0 text-sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{t.feedback!.length > 600 ? `${t.feedback!.slice(0, 600)}…` : t.feedback}</p>
          </article>
        )) : <p className="m-0 px-4 pb-4 text-sm" style={muted}>No feedback recorded yet. Paste it into the bid&apos;s Result page when the buyer sends it.</p>}
      </section>

      <div className="flex flex-col gap-4 min-w-0">
        <section className="nl-panel flex flex-col" aria-label="Lowest-marked answers">
          <h2 className="m-0 p-4 pb-2 text-base font-bold">Lowest-marked answers</h2>
          {data.weakest.length ? data.weakest.map(q => (
            <div key={q.id} className="flex items-start gap-3 px-4 py-2.5" style={{ borderTop: "1px solid var(--nl-border)" }}>
              <Chip tone={scoreTone(q.score)}>{q.score}%</Chip>
              <div className="flex min-w-0 flex-col gap-0.5 text-sm">
                <Link href={`/tenders/${q.tender.id}?section=questions&q=${q.id}`} style={{ color: "var(--nl-text)" }}><strong>{q.number}</strong> {q.wording.length > 120 ? `${q.wording.slice(0, 120)}…` : q.wording}</Link>
                <span className="text-xs" style={muted}>{q.tender.title}{q.scoreNote ? ` · "${q.scoreNote}"` : ""}</span>
              </div>
            </div>
          )) : <p className="m-0 px-4 pb-4 text-sm" style={muted}>No answers marked yet.</p>}
        </section>

        {data.full && (
          <section className="nl-panel flex flex-col" aria-label="Library answers by score">
            <h2 className="m-0 p-4 pb-2 text-base font-bold">Library answers by score</h2>
            {data.library.length ? data.library.map(l => (
              <div key={l.id} className="flex items-center gap-3 px-4 py-2.5 text-sm" style={{ borderTop: "1px solid var(--nl-border)" }}>
                <Chip tone={scoreTone(l.avgScore)}>{l.avgScore}%</Chip>
                <Link href={`/tenders/library?tab=answers`} className="min-w-0 flex-1" style={{ color: "var(--nl-text)" }}>{l.title}</Link>
                <span className="text-xs" style={muted}>{TOPIC_LABEL[l.topic] ?? l.topic} · {l.timesUsed} {l.timesUsed === 1 ? "bid" : "bids"}</span>
              </div>
            )) : <p className="m-0 px-4 pb-4 text-sm" style={muted}>Once answers that came from the library are marked, each library answer shows its average score here.</p>}
          </section>
        )}
      </div>
    </div>
  );
}
