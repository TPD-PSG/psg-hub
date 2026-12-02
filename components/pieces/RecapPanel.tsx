"use client";

// End of build recap (roadmap idea from TWS, 2 Dec 2026): anyone on the build adds problems (with
// the steps to put them right next time), what worked well, and lessons for next time. Lessons go
// into the workshop's Lessons library and can scroll past in a banner on pages people choose.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { LESSON_KINDS, LESSON_LABELS, TEXT_MAX, type LessonKind } from "@/lib/buildLessons";
import { card, h2, muted, input, label as lbl, btnSolid } from "@/lib/twsUi";

type Lesson = { id: number; kind: LessonKind; text: string; fix: string | null; author: string | null; createdAt: string; canDelete: boolean };

const PROMPTS: Record<LessonKind, { text: string; placeholder: string }> = {
  problem: { text: "What went wrong", placeholder: "e.g. The truck flats flexed once the skins were on" },
  went_well: { text: "What worked well", placeholder: "e.g. Pre-cutting all the ply on the CNC saved two days" },
  lesson: { text: "Lesson for next time", placeholder: "e.g. When quoting panelled flats, CNC ply plus extra scenic time beats building from softwood planks" },
};

export default function RecapPanel({ jobId, libraryHref }: { jobId: number; libraryHref?: string }) {
  const [rows, setRows] = useState<Lesson[] | null>(null);
  const [kind, setKind] = useState<LessonKind>("problem");
  const [text, setText] = useState("");
  const [fix, setFix] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/build-recap/${jobId}`).catch(() => null);
    const d = r?.ok ? await r.json() : null;
    setRows(Array.isArray(d?.lessons) ? d.lessons : []);
  }, [jobId]);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch(`/api/build-recap/${jobId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, text, fix }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { const d = await r?.json().catch(() => ({})); await alertDialog(d?.error ?? "Couldn't save that"); return; }
    setText(""); setFix("");
    load();
  }
  async function remove(l: Lesson) {
    if (!(await confirmDialog("Remove this from the recap?", { confirmLabel: "Remove", danger: true }))) return;
    const r = await fetch(`/api/build-lessons/${l.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { const d = await r?.json().catch(() => ({})); await alertDialog(d?.error ?? "Couldn't remove it"); }
    load();
  }

  return (
    <section style={card} className="flex flex-col gap-4" aria-labelledby={`recap-${jobId}`}>
      <div className="flex flex-col gap-1">
        <h2 id={`recap-${jobId}`} style={h2}>End of build recap</h2>
        <p className="m-0 text-sm" style={muted}>
          Problems on this build and how to put them right next time, what worked well, and lessons to keep. Lessons go into the workshop&apos;s
          {libraryHref ? <> <a href={libraryHref} style={{ color: "var(--tws-accent-ink)", fontWeight: 600 }}>Lessons</a> library</> : " Lessons library"}.
        </p>
      </div>

      <form onSubmit={add} className="flex flex-col gap-3">
        <div role="radiogroup" aria-label="What are you adding" className="flex gap-2 flex-wrap">
          {LESSON_KINDS.map(k => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className="px-3 py-1.5 text-sm font-bold"
              style={kind === k ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)", border: "1px solid var(--tws-char)" } : { border: "1px solid var(--tws-line)", color: "var(--tws-ink)", background: "transparent" }}>
              {LESSON_LABELS[k]}
            </button>
          ))}
        </div>
        <label className="block">
          <span style={lbl}>{PROMPTS[kind].text}</span>
          <textarea rows={3} maxLength={TEXT_MAX} style={input} value={text} onChange={e => setText(e.target.value)} placeholder={PROMPTS[kind].placeholder} />
        </label>
        {kind === "problem" && (
          <label className="block">
            <span style={lbl}>How to put it right next time</span>
            <textarea rows={2} maxLength={TEXT_MAX} style={input} value={fix} onChange={e => setFix(e.target.value)} placeholder="e.g. Use smaller stock in a stronger configuration to save weight and stop the flex" />
          </label>
        )}
        <div><button type="submit" disabled={busy || !text.trim()} style={{ ...btnSolid, opacity: busy || !text.trim() ? 0.5 : 1 }}>Add to recap</button></div>
      </form>

      {rows === null ? <p className="m-0 text-sm" style={muted}>Loading…</p> : rows.length === 0 ? (
        <p className="m-0 text-sm" style={muted}>Nothing in the recap yet.</p>
      ) : (
        LESSON_KINDS.filter(k => rows.some(r => r.kind === k)).map(k => (
          <div key={k} className="flex flex-col gap-2">
            <h3 className="m-0 text-sm font-bold" style={{ color: "var(--tws-ink)" }}>{LESSON_LABELS[k]} <span style={muted}>({rows.filter(r => r.kind === k).length})</span></h3>
            <ul className="m-0 p-0 flex flex-col gap-2" style={{ listStyle: "none" }}>
              {rows.filter(r => r.kind === k).map(r => (
                <li key={r.id} className="p-3 flex flex-col gap-1" style={{ border: "1px solid var(--tws-line)", borderLeft: `4px solid ${k === "problem" ? "var(--tws-warn-ink)" : k === "went_well" ? "var(--tws-accent)" : "var(--tws-char)"}` }}>
                  <p className="m-0 text-sm whitespace-pre-wrap" style={{ color: "var(--tws-ink)" }}>{r.text}</p>
                  {r.fix && <p className="m-0 text-sm whitespace-pre-wrap" style={{ color: "var(--tws-ink)" }}><strong>Next time:</strong> {r.fix}</p>}
                  <div className="flex gap-3 items-center text-xs" style={muted}>
                    <span>{r.author ?? "Someone"} · {new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                    {r.canDelete && <button type="button" onClick={() => remove(r)} className="underline" style={{ color: "var(--tws-muted)" }}>Remove</button>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
