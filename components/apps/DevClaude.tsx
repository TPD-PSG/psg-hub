"use client";

// Apps development stage 11 (16 Dec 2026): the Ask Claude panel (on each app, the dev schedule and each idea).
// Claude suggests; you choose Add all, Add picked or Discard. Nothing changes until you add it.
import { useEffect, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { canAdd, describeSuggestion, isAdded, poundsText, type ClaudeRunView, type ClaudeScope, type SpendView } from "@/lib/devClaudeCore";
import { SidePanel, bad, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, good, inputCls, inputStyle, muted } from "@/components/apps/AppsUi";

export type Preset = { label: string; question: string; pickRoadmap?: boolean };
type Props = {
  scope: ClaudeScope; appKey?: string; ideaId?: number; title: string; presets: Preset[];
  roadmap?: { id: number; title: string; column: string }[]; names?: Record<string, string>; fromWeek?: string;
  onAdded?: () => void; buttonLabel?: string; ghost?: boolean;
};

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

export function AskClaude(p: Props) {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState(false);
  // The page catches up with what was added when the panel closes, so you can see what you added first
  const close = () => { setOpen(false); if (added) { setAdded(false); p.onAdded?.(); } };
  return <>
    <button type="button" onClick={() => setOpen(true)} className={p.ghost ? btnGhost : btnSolid} style={p.ghost ? btnGhostStyle : btnSolidStyle}><Sparkles size={14} aria-hidden /> {p.buttonLabel ?? "Ask Claude"}</button>
    {open && <SidePanel title={p.title} onClose={close}><AskClaudeBody {...p} onAdded={() => setAdded(true)} /></SidePanel>}
  </>;
}

function AskClaudeBody({ scope, appKey, ideaId, presets, roadmap = [], names = {}, fromWeek, onAdded }: Props) {
  const [runs, setRuns] = useState<ClaudeRunView[]>([]);
  const [spend, setSpend] = useState<SpendView | null>(null);
  const [question, setQuestion] = useState("");
  const [pickFor, setPickFor] = useState<Preset | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const qs = new URLSearchParams({ scope, ...(appKey ? { appKey } : {}), ...(ideaId ? { ideaId: String(ideaId) } : {}) }).toString();

  useEffect(() => {
    let live = true;
    fetch(`/api/apps/dev/claude?${qs}`).then(r => r.json()).then(j => { if (!live) return; setRuns(j.runs ?? []); setSpend(j.spend ?? null); tickAll(j.runs?.[0]); }).catch(() => {});
    return () => { live = false; };
  }, [qs]);

  function tickAll(run?: ClaudeRunView) {
    setTicked(new Set(run && run.status === "open" ? run.suggestions.map((s, i) => (canAdd(s) && !isAdded(s) ? i : -1)).filter(i => i >= 0) : []));
  }
  const latest = runs[0] ?? null;
  const replace = (r: ClaudeRunView) => setRuns(x => x.map(y => (y.id === r.id ? r : y)));

  async function ask(text: string) {
    if (!text.trim()) return;
    setAsking(true); setError(null);
    try {
      const res = await fetch("/api/apps/dev/claude", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scope, appKey, ideaId, question: text, fromWeek }) });
      const j = await res.json().catch(() => null);
      if (j?.spend) setSpend(j.spend);
      if (!res.ok) throw new Error(j?.error ?? "Claude couldn't answer just now");
      setRuns(x => [j.run, ...x]); tickAll(j.run); setQuestion(""); setPickFor(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Claude couldn't answer just now"); }
    finally { setAsking(false); }
  }

  async function act(run: ClaudeRunView, body: Record<string, unknown>) {
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/apps/dev/claude/${run.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => null);
      if (j?.run) { replace(j.run); tickAll(j.run); }
      if (!res.ok || j?.run?.error) setError(j?.error ?? j?.run?.error ?? "Couldn't add those");
      if (res.ok && body.add) onAdded?.();
    } catch { setError("Couldn't add those"); }
    finally { setBusy(false); }
  }

  const off = spend && !spend.on;
  const stopped = spend?.stopped;
  return (
    <div className="space-y-4">
      {spend && (
        <p className="text-xs m-0" style={spend.warn ? { color: "#F5C97A" } : muted}>
          {off ? "Ask Claude is switched off until its key is added in Railway (APPS_ANTHROPIC_API_KEY)." : `${poundsText(spend.spentPence)} of this month's ${poundsText(spend.capPence)} used${stopped ? ": the limit is reached, so it starts again on the 1st." : spend.warn ? ": nearly at the limit." : "."}`}
        </p>
      )}
      <p className="text-xs m-0" style={muted}>Claude sees only what&apos;s in the Hub, not your chats. It suggests; nothing changes until you add it.</p>

      <div className="flex flex-wrap gap-2">
        {presets.map(pr => (
          <button key={pr.label} type="button" disabled={asking || !!off || !!stopped} onClick={() => (pr.pickRoadmap ? setPickFor(pr) : void ask(pr.question))} className={btnGhost} style={btnGhostStyle}>{pr.label}</button>
        ))}
      </div>
      {pickFor && (
        <label className="block text-sm"><span className="text-white font-semibold">Which roadmap item?</span>
          <select className={`${inputCls} mt-1`} style={inputStyle} defaultValue="" disabled={asking} onChange={e => { const it = roadmap.find(r => r.id === Number(e.target.value)); if (it) void ask(pickFor.question.replace("{item}", `[roadmap ${it.id}] "${it.title}"`)); }}>
            <option value="" disabled>Pick one</option>
            {roadmap.map(r => <option key={r.id} value={r.id}>{r.column === "now" ? "Now" : r.column === "next" ? "Next" : "Later"}: {r.title}</option>)}
          </select>
          {roadmap.length === 0 && <span className="text-xs" style={muted}>No roadmap items yet.</span>}
        </label>
      )}
      <form onSubmit={e => { e.preventDefault(); void ask(question); }} className="space-y-2">
        <textarea value={question} onChange={e => setQuestion(e.target.value)} maxLength={2000} rows={3} disabled={asking || !!off || !!stopped} placeholder="Or ask in your own words" className={inputCls} style={inputStyle} aria-label="Your question for Claude" />
        <button type="submit" disabled={asking || !question.trim() || !!off || !!stopped} className={btnSolid} style={btnSolidStyle}>{asking ? "Claude is thinking… (this can take a minute)" : "Ask"}</button>
      </form>
      {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}

      {latest && <RunCard run={latest} names={names} ticked={ticked} setTicked={setTicked} busy={busy} onAdd={add => void act(latest, { add })} onDiscard={() => void act(latest, { discard: true })} />}

      {runs.length > 1 && (
        <section aria-label="Earlier answers">
          <h3 className="text-sm font-bold text-white m-0 mb-1">Earlier</h3>
          <ul className="m-0 p-0 list-none">
            {runs.slice(1).map(r => {
              const added = r.suggestions.filter(isAdded).length;
              return <li key={r.id} className="border-t py-2 text-xs" style={{ borderColor: "var(--psg-card-border)" }}>
                <div className="text-white">{r.question}</div>
                <div style={muted}>{r.who ?? "Someone"} · {when(r.at)} · {r.status === "failed" ? `didn't work: ${r.error}` : r.status === "discarded" ? "discarded" : `${added} of ${r.suggestions.filter(canAdd).length} added${r.decidedBy ? ` by ${r.decidedBy}` : ""}`}</div>
              </li>;
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function RunCard({ run, names, ticked, setTicked, busy, onAdd, onDiscard }: { run: ClaudeRunView; names: Record<string, string>; ticked: Set<number>; setTicked: (s: Set<number>) => void; busy: boolean; onAdd: (add: number[] | "all") => void; onDiscard: () => void }) {
  const open = run.status === "open";
  const waiting = run.suggestions.map((s, i) => (canAdd(s) && !isAdded(s) ? i : -1)).filter(i => i >= 0);
  return (
    <section className="rounded-lg border p-3 space-y-3" style={{ borderColor: "var(--psg-card-border)" }} aria-label="Claude's answer">
      <div className="text-xs" style={muted}>{run.who ?? "Someone"} asked · {when(run.at)}</div>
      <p className="text-sm m-0 text-white font-semibold">{run.question}</p>
      {run.status === "failed" ? <p className="text-sm m-0" style={bad}>{run.error}</p> : <>
        {run.answer && <p className="text-sm m-0 whitespace-pre-wrap" style={{ color: "#DCE2F5" }}>{run.answer}</p>}
        {run.suggestions.length > 0 && (
          <ul className="m-0 p-0 list-none space-y-2">
            {run.suggestions.map((s, i) => {
              const added = isAdded(s);
              return <li key={i} className="rounded border p-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                <label className="flex items-start gap-2">
                  {canAdd(s) && (added ? <Check size={16} aria-label="Added" style={good} className="mt-0.5 shrink-0" /> : <input type="checkbox" className="mt-1" disabled={!open || busy} checked={ticked.has(i)} onChange={e => { const n = new Set(ticked); if (e.target.checked) n.add(i); else n.delete(i); setTicked(n); }} />)}
                  <span className="min-w-0">
                    <span className="block text-white font-semibold">{describeSuggestion(s, names)}{added && <span className="text-xs font-normal ml-2" style={good}>Added</span>}</span>
                    {s.type === "note" && s.title && s.note && <span className="block text-xs mt-0.5" style={{ color: "#DCE2F5" }}>{s.note}</span>}
                    {s.type !== "note" && s.note && <details className="mt-1"><summary className="text-xs cursor-pointer" style={muted}>{s.type === "work" ? "Brief" : s.type === "score" ? "Why" : "Note"}</summary><p className="text-xs m-0 mt-1 whitespace-pre-wrap" style={{ color: "#DCE2F5" }}>{s.note}</p></details>}
                    {s.competitors && <span className="block text-xs mt-1" style={{ color: "#DCE2F5" }}>Competitors: {s.competitors}</span>}
                  </span>
                </label>
              </li>;
            })}
          </ul>
        )}
        {open && waiting.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => onAdd("all")} className={btnSolid} style={btnSolidStyle}>Add all</button>
            <button type="button" disabled={busy || ![...ticked].some(i => waiting.includes(i))} onClick={() => onAdd([...ticked].filter(i => waiting.includes(i)))} className={btnGhost} style={btnGhostStyle}>Add picked ({[...ticked].filter(i => waiting.includes(i)).length})</button>
            <button type="button" disabled={busy} onClick={onDiscard} className={btnGhost} style={btnGhostStyle}>Discard</button>
          </div>
        )}
        {run.status === "discarded" && <p className="text-xs m-0" style={muted}>Discarded{run.decidedBy ? ` by ${run.decidedBy}` : ""}.</p>}
        {run.status === "done" && run.suggestions.some(isAdded) && <p className="text-xs m-0" style={good}>Added{run.decidedBy ? ` by ${run.decidedBy}` : ""}. Each one shows in the app&apos;s history as via Claude.</p>}
      </>}
    </section>
  );
}
