"use client";

// The top of a build's stage page (TWS stage rework, 1 Dec 2026): where the build is in this stage,
// Start / Mark as complete / Reopen, the stage's notes, and links to the stages either side.
// Starting from Build on waits for the drawings to be signed off; an admin can override with a reason.
import { useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { BUILD_STAGES, stageIndex, type BuildStage } from "@/lib/buildStages";
import type { StageRow } from "@/lib/jobStages";
import { card, h2, muted, btnSolid, btnLine, input, label as lbl } from "@/lib/twsUi";

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export default function StagePanel({ jobId, base, stage, stages, onStages }: {
  jobId: number; base: string; stage: BuildStage; stages: StageRow[]; onStages: (s: StageRow[]) => void;
}) {
  const row = stages.find(s => s.stage === stage)!;
  const i = stageIndex(stage);
  const prev = i > 0 ? BUILD_STAGES[i - 1] : null, next = i < BUILD_STAGES.length - 1 ? BUILD_STAGES[i + 1] : null;
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState(row.notes ?? "");
  const [gate, setGate] = useState<{ message: string; canOverride: boolean; reason: string } | null>(null);
  const others = stages.filter(s => s.status === "open" && s.stage !== stage);

  async function act(action: "start" | "complete" | "reopen" | "notes", extra: Record<string, unknown> = {}) {
    setBusy(true);
    let res: Response;
    // A dropped connection clears busy and says so, rather than leaving the buttons stuck.
    try { res = await fetch(`/api/jobs/${jobId}/stages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage, action, ...extra }) }); }
    catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); return false; }
    finally { setBusy(false); }
    const d = await res.json().catch(() => ({}));
    if (res.status === 409 && d.blockers) { setGate({ message: d.error, canOverride: !!d.canOverride, reason: "" }); return false; }
    if (!res.ok) { await alertDialog(d.error ?? "That didn't work"); return false; }
    setGate(null);
    onStages(d.stages);
    return true;
  }
  const complete = async () => { if (await confirmDialog(`Mark ${row.label} as complete? It comes off the build's current stages (you can reopen it).`, { confirmLabel: "Mark as complete" })) await act("complete"); };

  const status = row.status === "open" ? `Under way since ${when(row.openedAt!)}${row.openedBy ? ` (started by ${row.openedBy})` : ""}`
    : row.status === "done" ? `Complete ${when(row.completedAt!)}${row.completedBy ? ` (${row.completedBy})` : ""}` : "Not started";

  return (
    <section style={card} className="flex flex-col gap-3" aria-label={`${row.label} stage`}>
      <div className="flex flex-wrap justify-between gap-3 items-start">
        <div className="flex flex-col gap-1 min-w-0">
          <h2 style={h2}>Stage {i + 1} · {row.label}</h2>
          <span className="text-sm font-semibold" style={{ color: row.status === "done" ? "var(--tws-accent-ink)" : row.status === "open" ? "var(--tws-ink)" : "var(--tws-muted)" }}>{row.status === "done" ? "✓ " : ""}{status}</span>
          <span className="text-xs" style={muted}>
            {row.together ? "Runs alongside the other stages once the build is confirmed." : stage === "finished" ? "Starts once stages 3 to 9 are all complete." : stage === "delivery" ? "Starts when the build is marked as finished." : "One at a time, before the others."}
            {others.length ? ` Also under way: ${others.map(o => o.label).join(", ")}.` : ""}
          </span>
        </div>
        <div className="flex gap-2 flex-wrap">
          {row.status === "todo" && <button type="button" style={btnSolid} disabled={busy || !row.canStart} onClick={() => act("start")} title={row.why ?? undefined}>Start {row.label}</button>}
          {row.status === "open" && <button type="button" style={btnSolid} disabled={busy || !!row.completeWhy} onClick={complete} title={row.completeWhy ?? undefined}>✓ Mark as complete</button>}
          {row.status === "done" && <button type="button" style={btnLine} disabled={busy} onClick={() => act("reopen")}>Reopen</button>}
        </div>
      </div>
      {row.status === "todo" && row.why && <p className="text-sm m-0" style={muted}>Not yet: {row.why}.</p>}
      {row.status === "open" && row.completeWhy && <p className="text-sm m-0" style={muted}>Can be marked complete once everything&apos;s done: {row.completeWhy}.</p>}

      {gate && (
        <div role="alert" className="flex flex-col gap-2 px-4 py-3 text-sm" style={{ background: "var(--tws-warn-bg)", border: "1px solid var(--tws-warn-line)", color: "var(--tws-warn-ink)" }}>
          <strong>Not yet: {gate.message}</strong>
          {gate.canOverride ? (
            <form onSubmit={e => { e.preventDefault(); if (gate.reason.trim()) act("start", { override: true, overrideReason: gate.reason.trim() }); }} className="flex flex-wrap gap-2 items-end">
              <div className="flex-1 min-w-[240px]"><label htmlFor="stage-gate" style={lbl}>Override as an admin: why is it OK to go ahead? (logged on the build)</label>
                <input id="stage-gate" required style={input} value={gate.reason} onChange={e => setGate({ ...gate, reason: e.target.value })} placeholder="e.g. client approved on site visit, drawings to follow" /></div>
              <button type="submit" disabled={busy} style={{ ...btnSolid, padding: "8px 14px" }}>Override and start</button>
              <button type="button" onClick={() => setGate(null)} style={{ ...btnLine, padding: "8px 14px" }}>Cancel</button>
            </form>
          ) : <span>Get the drawings signed off first (an admin can override if needed). <button type="button" onClick={() => setGate(null)} className="underline">OK</button></span>}
        </div>
      )}

      {row.status !== "todo" && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="stage-notes" style={lbl}>Notes for this stage</label>
          <textarea id="stage-notes" style={input} rows={3} maxLength={5000} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Anything the team should know about this stage" />
          {notes !== (row.notes ?? "") && <button type="button" style={{ ...btnLine, padding: "6px 12px", alignSelf: "flex-start" }} disabled={busy} onClick={() => act("notes", { notes })}>Save notes</button>}
        </div>
      )}

      <nav className="flex justify-between gap-2 text-sm font-semibold" aria-label="Other stages">
        {prev ? <Link href={`${base}/stage/${prev.key}`} style={{ color: "var(--tws-accent-ink)" }}>← {prev.label}</Link> : <span />}
        <Link href={base} style={{ color: "var(--tws-accent-ink)" }}>Build overview</Link>
        {next ? <Link href={`${base}/stage/${next.key}`} style={{ color: "var(--tws-accent-ink)" }}>{next.label} →</Link> : <span />}
      </nav>
    </section>
  );
}
