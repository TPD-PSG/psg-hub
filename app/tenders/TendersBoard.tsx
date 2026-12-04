"use client";

// Tenders pipeline (build brief, screen 1): five columns from Watching to Result; drag a card to
// move it. Above the board: closing in 7 days, value in play, win rate and library health, and a
// banner for any tender that needs a go / no-go today.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button, EmptyState, StatTile } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { alertDialog } from "@/components/Dialogs";
import { OUTCOME_LABEL, TENDER_STAGES, boardStats, closeLabel, needsDecision, shortMoney } from "@/lib/tendersCore";
import NewMatches from "./NewMatches";
import { BLANK_TENDER, BID_ACCENT, Countdown, TenderForm, formBody, type BoardData, type TenderCard } from "./tenderUi";

export default function TendersBoard({ initial }: { initial: BoardData }) {
  const router = useRouter();
  const [tenders, setTenders] = useState(initial.tenders);
  const [adding, setAdding] = useState(false);
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [askResult, setAskResult] = useState<TenderCard | null>(null);
  const stats = useMemo(() => boardStats(tenders), [tenders]);
  const decideToday = tenders.filter(t => needsDecision(t));

  async function move(t: TenderCard, stage: string, outcome?: string) {
    if (t.stage === stage && !outcome) return;
    if (stage === "result" && !outcome) return setAskResult(t);
    const before = tenders;
    setTenders(ts => ts.map(x => (x.id === t.id ? { ...x, stage, outcome: outcome ?? (stage === "result" ? x.outcome : null) } : x)));
    const res = await fetch(`/api/tenders/${t.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(outcome ? { stage, outcome } : { stage }) });
    if (!res.ok) {
      setTenders(before);
      await alertDialog((await res.json().catch(() => ({}))).error ?? "Couldn't move it");
      return;
    }
    const d = await res.json();
    setTenders(ts => ts.map(x => (x.id === t.id ? { ...x, stage: d.stage, outcome: d.outcome, resultAt: d.resultAt, decision: d.decision } : x)));
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <h1 className="m-0" style={{ fontSize: 28, fontWeight: 800 }}>Tenders pipeline</h1>
          <p className="m-0 text-sm" style={{ color: "var(--nl-text-muted)" }}>Public tenders for event management and production · drag a card to move it</p>
        </div>
        {initial.full && <div className="ml-auto"><Button icon={Plus} onClick={() => setAdding(true)}>Add a tender</Button></div>}
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        <StatTile label="Closing in 7 days" value={stats.closingSoon}
          line={stats.firstClosing ? `${stats.firstClosing.title.split(/\s[–-]\s/)[0]} first · ${closeLabel(stats.firstClosing.closesAt)}` : "Nothing closing this week"} />
        <StatTile label="In play" value={shortMoney(stats.inPlay) || "£0"} line="excludes frameworks" />
        <StatTile label="Win rate" value={stats.winRate == null ? "–" : `${stats.winRate}%`} line={stats.decidedCount ? `last 12 months · ${stats.decidedCount} decided` : "last 12 months · no results yet"} />
        {initial.outOfDate != null && (
          <StatTile label="Library health" value={`${initial.outOfDate} out of date`} tone={initial.outOfDate ? "warn" : undefined} line="register items and library answers" href="/tenders/library" />
        )}
      </div>

      {decideToday.map(t => (
        <div key={t.id} role="status" className="flex flex-wrap items-center gap-3 px-4 py-3" style={{ background: "var(--nl-warn-bg)", border: "1px solid var(--nl-warn-border)" }}>
          <strong style={{ color: "var(--nl-warn)" }}>Decide today</strong>
          <span className="text-sm min-w-0">{t.title} closes {closeLabel(t.closesAt)}. Go or no-go needed before work starts.</span>
          <Link href={`/tenders/${t.id}?section=gonogo`} className="ml-auto text-sm font-bold underline nl-focus" style={{ color: "var(--nl-text)" }}>Open go / no-go →</Link>
        </div>
      ))}

      {tenders.length === 0 ? (
        <div className="nl-panel">
          <EmptyState title="No tenders yet" line={initial.full ? "Add the tenders you're watching, with their closing dates, and they'll show here." : "Bids you're added to will show here."}
            action={initial.full ? <Button icon={Plus} onClick={() => setAdding(true)}>Add a tender</Button> : undefined} />
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(5, minmax(200px, 1fr))", minWidth: 1050 }}>
            {TENDER_STAGES.map(s => {
              const cards = tenders.filter(t => t.stage === s.key);
              return (
                <section key={s.key} aria-label={s.label} className="flex flex-col gap-2 min-w-0 p-1"
                  style={{ outline: over === s.key ? `2px dashed ${BID_ACCENT}` : "none", minHeight: 160 }}
                  onDragOver={e => { if (dragId != null) { e.preventDefault(); setOver(s.key); } }}
                  onDragLeave={() => setOver(o => (o === s.key ? null : o))}
                  onDrop={e => { e.preventDefault(); setOver(null); const t = tenders.find(x => x.id === dragId); setDragId(null); if (t) move(t, s.key); }}>
                  <div className="flex items-center justify-between px-1 pb-1">
                    <h2 className="nl-caps m-0">{s.label}</h2>
                    <span className="nl-caps">{cards.length}</span>
                  </div>
                  {cards.map(t => <Card key={t.id} t={t} onDragStart={() => setDragId(t.id)} onDragEnd={() => { setDragId(null); setOver(null); }} />)}
                  {cards.length === 0 && <span className="text-xs px-1" style={{ color: "var(--nl-text-muted)" }}>Nothing here yet</span>}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {initial.feeds && <NewMatches initial={initial.feeds} />}

      {adding && (
        <TenderForm title="Add a tender" creating initial={BLANK_TENDER} staff={initial.staff} full={initial.full} onClose={() => setAdding(false)}
          onSave={async f => {
            const res = await fetch("/api/tenders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(formBody(f, initial.full, true)) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) return d.error ?? "Couldn't add it";
            setAdding(false);
            router.push(`/tenders/${d.id}`);
            return null;
          }} />
      )}

      {askResult && (
        <Modal title="How did it end?" onClose={() => setAskResult(null)}>
          <p className="text-sm mt-0">{askResult.title}</p>
          <div className="flex flex-wrap gap-2">
            {(["won", "lost", "withdrawn"] as const).map(o => (
              <button key={o} type="button" className={`nl-btn ${o === "won" ? "nl-btn-primary" : "nl-btn-outline"}`} onClick={() => { const t = askResult; setAskResult(null); move(t, "result", o); }}>{OUTCOME_LABEL[o]}</button>
            ))}
          </div>
          <p className="text-xs mb-0" style={{ color: "var(--nl-text-muted)" }}>For a tender we decided not to bid for, use No-go on its Go / no-go page instead.</p>
        </Modal>
      )}
    </div>
  );
}

function Card({ t, onDragStart, onDragEnd }: { t: TenderCard; onDragStart: () => void; onDragEnd: () => void }) {
  const done = t.stage === "result";
  return (
    <Link href={`/tenders/${t.id}`} draggable onDragStart={e => { e.dataTransfer.effectAllowed = "move"; onDragStart(); }} onDragEnd={onDragEnd}
      className="nl-panel nl-focus flex flex-col gap-1.5 p-3" style={{ textDecoration: "none", color: "var(--nl-text)", opacity: done && t.outcome !== "won" ? 0.75 : 1 }}>
      <span className="font-bold text-sm leading-snug">{t.title}</span>
      {t.buyer && <span className="text-xs" style={{ color: "var(--nl-text-muted)" }}>{t.buyer}</span>}
      <span className="flex flex-wrap gap-1.5">
        {done ? <span className={`nl-chip${t.outcome === "won" ? " nl-chip-good" : ""}`}>{OUTCOME_LABEL[t.outcome ?? ""] ?? "Result"}</span> : t.stage !== "submitted" && <Countdown closesAt={t.closesAt} />}
        {t.value != null && <span className="nl-chip">{shortMoney(t.value)}{t.framework ? " framework" : ""}</span>}
      </span>
      <span className="text-xs" style={{ color: "var(--nl-text-muted)" }}>
        {t.closesAt ? `Closes ${closeLabel(t.closesAt)}` : "No closing date"}{t.portal ? ` · ${t.portal}` : ""}
      </span>
    </Link>
  );
}
