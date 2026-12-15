"use client";
// A show's Close-down (14 Dec 2026): the close-down checklist, lessons learnt, crew ratings with
// "would you book them again", and supplier ratings. Ratings also show on each crew member's and
// supplier's own record. PSG staff only.
import Link from "next/link";
import { useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { checklistItems, progress, type Checklist } from "@/lib/advancingChecklistCore";
import { CLOSE_DOWN, LESSON_KINDS, REBOOK } from "@/lib/closeDownCore";
import type { TabProps } from "../shared";

type Rating = { id: number; score: number; note: string | null; by: string; mine: boolean; at: string; rebook?: string };
type D = {
  checklist: Checklist; auto: Record<string, boolean>;
  lessons: { id: number; kind: string; text: string; fix: string | null; by: string | null; at: string; canDelete: boolean }[];
  crew: { crewId: number; name: string; role: string | null; ratings: Rating[] }[];
  suppliers: { supplierId: number; name: string; ratings: Rating[] }[];
  allSuppliers: { id: number; name: string }[];
  companyKit?: { id: number; number: string; name: string; outAt: string; dueBack: string | null; backAt: string | null; overdue: boolean }[]; // Assets stage 8
};
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const inp = "rounded px-2 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const REBOOK_COLOUR: Record<string, string> = { yes: "#86efac", maybe: "#fcd34d", no: "#fca5a5" };

export default function CloseDownTab({ prod }: TabProps) {
  const [d, setD] = useState<D | null>(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/productions/${prod.id}/closedown`).then(async r => { const j = await r.json().catch(() => null); if (!live) return; if (r.ok) setD(j); else setFailed(j?.error ?? "Close-down couldn't load"); }).catch(() => live && setFailed("Couldn't reach the Hub"));
    return () => { live = false; };
  }, [prod.id]);
  async function act(body: Record<string, unknown>) {
    setBusy(true);
    const r = await fetch(`/api/productions/${prod.id}/closedown`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) { await alertDialog(j?.error ?? "Couldn't reach the Hub. Check your connection and try again."); return false; }
    setD(j); return true;
  }
  if (failed) return <p className="text-sm p-4" style={muted}>{failed}</p>;
  if (!d) return <p className="text-sm p-4" style={muted}>Loading close-down…</p>;
  const items = checklistItems(d.checklist, d.auto, CLOSE_DOWN);
  const p = progress(items);
  return (
    <div className="space-y-4">
      <section aria-label="Close-down checklist" className="rounded-lg border p-4" style={card}>
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <h2 className="font-semibold text-white m-0">Close-down checklist</h2>
          <span className="text-sm" style={{ color: p.done === p.of ? "#86efac" : "var(--psg-muted)" }}>{p.done} of {p.of} done</span>
        </div>
        <div className="grid gap-1 md:grid-cols-2">
          {items.map(i => (
            <label key={i.key} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={i.done} disabled={busy || i.auto} onChange={e => void act({ action: "tick", tick: i.key, done: e.target.checked })} />
              <span style={{ color: i.done ? "var(--psg-muted)" : "white", textDecoration: i.done ? "line-through" : undefined }}>
                {i.label}{i.auto ? <span style={muted}> (from the Hub)</span> : i.tick ? <span style={muted}> · {i.tick.by ?? "someone"}, {new Date(i.tick.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span> : null}
              </span>
              {i.custom && <button type="button" aria-label={`Remove ${i.label}`} className="text-xs text-red-400" onClick={() => void act({ action: "tick", remove: i.key })}>✕</button>}
            </label>
          ))}
        </div>
        <AddLine onAdd={label => act({ action: "tick", add: label })} />
      </section>

      {(d.companyKit?.length ?? 0) > 0 && (
        <section aria-label="Company kit on the show" className="rounded-lg border p-4 space-y-2" style={card}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold text-white m-0">Company kit on the show</h2>
            <Link href="/assets/out" className="text-sm" style={{ color: "#C9D2F0" }}>Scan kit back</Link>
          </div>
          <p className="text-xs m-0" style={muted}>Our own kit (Assets) sent out to this show. Anything not scanned back by the get-out goes to the show&apos;s team in Waiting on you.</p>
          <ul className="m-0 pl-0 list-none text-sm space-y-1">
            {d.companyKit!.map(k => (
              <li key={k.id} style={{ color: k.backAt ? "var(--psg-muted)" : k.overdue ? "#fca5a5" : "white" }}>
                <Link href={`/assets/${encodeURIComponent(k.number)}`} style={{ color: "inherit" }}>{k.number} {k.name}</Link>
                {" · "}{k.backAt ? `back ${new Date(k.backAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : k.overdue ? "not back: overdue" : k.dueBack ? `due back ${new Date(k.dueBack).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "out"}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Lessons d={d} busy={busy} act={act} />

      <section aria-label="Crew ratings" className="rounded-lg border p-4 space-y-2" style={card}>
        <h2 className="font-semibold text-white m-0">Crew: would we book them again?</h2>
        <p className="text-xs m-0" style={muted}>Your rating of each person on the show. It shows on their crew profile for people with the Crew permission.</p>
        {d.crew.length === 0 ? <p className="text-sm" style={muted}>No crew on this show yet (Crew section).</p> :
          d.crew.map(c => <RateRow key={c.crewId} name={c.name} sub={c.role} ratings={c.ratings} withRebook busy={busy} onSave={x => act({ action: "rateCrew", crewId: c.crewId, ...x })} />)}
      </section>

      <Suppliers d={d} busy={busy} act={act} />
    </div>
  );
}

function AddLine({ onAdd }: { onAdd: (label: string) => Promise<boolean> }) {
  const [v, setV] = useState("");
  return (
    <form className="flex gap-2 mt-3" onSubmit={async e => { e.preventDefault(); if (v.trim() && await onAdd(v)) setV(""); }}>
      <input aria-label="Add a close-down line" placeholder="Add a line of your own" className={`${inp} flex-1`} style={inpStyle} value={v} onChange={e => setV(e.target.value)} />
      <button type="submit" disabled={!v.trim()} className="text-sm px-3 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Add</button>
    </form>
  );
}

function Lessons({ d, busy, act }: { d: D; busy: boolean; act: (b: Record<string, unknown>) => Promise<boolean> }) {
  const [kind, setKind] = useState<string>("went_well");
  const [text, setText] = useState("");
  const [fix, setFix] = useState("");
  return (
    <section aria-label="Lessons" className="rounded-lg border p-4 space-y-3" style={card}>
      <h2 className="font-semibold text-white m-0">Debrief: what we learnt</h2>
      {LESSON_KINDS.map(k => {
        const list = d.lessons.filter(l => l.kind === k.key);
        if (!list.length) return null;
        return (
          <div key={k.key}>
            <div className="text-xs font-semibold uppercase tracking-widest mb-1" style={muted}>{k.label}</div>
            <ul className="m-0 pl-4 space-y-1 text-sm text-white">
              {list.map(l => (
                <li key={l.id}>{l.text}{l.fix && <span style={muted}> · Next time: {l.fix}</span>} <span className="text-xs" style={muted}>({l.by ?? "PSG"})</span>
                  {l.canDelete && <button type="button" aria-label="Remove this note" className="text-xs text-red-400 ml-2" onClick={async () => { if (await confirmDialog("Remove this note?")) void act({ action: "deleteLesson", lessonId: l.id }); }}>✕</button>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {!d.lessons.length && <p className="text-sm m-0" style={muted}>Nothing written up yet.</p>}
      <form className="grid gap-2 md:grid-cols-[10rem_1fr]" onSubmit={async e => { e.preventDefault(); if (await act({ action: "lesson", kind, text, fix })) { setText(""); setFix(""); } }}>
        <select aria-label="Kind of note" className={inp} style={inpStyle} value={kind} onChange={e => setKind(e.target.value)}>{LESSON_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
        <input aria-label="The note" className={inp} style={inpStyle} placeholder="e.g. The get-in ran two hours over: the dock was shared" value={text} onChange={e => setText(e.target.value)} />
        {kind === "problem" && <><span /><input aria-label="What to do next time" className={inp} style={inpStyle} placeholder="What to do next time" value={fix} onChange={e => setFix(e.target.value)} /></>}
        <span /><div><button type="submit" disabled={busy || !text.trim()} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Add note</button></div>
      </form>
    </section>
  );
}

function Suppliers({ d, busy, act }: { d: D; busy: boolean; act: (b: Record<string, unknown>) => Promise<boolean> }) {
  const [extra, setExtra] = useState<{ supplierId: number; name: string }[]>([]);
  const [pick, setPick] = useState("");
  const shown = [...d.suppliers, ...extra.filter(x => !d.suppliers.some(s => s.supplierId === x.supplierId)).map(x => ({ ...x, ratings: [] as Rating[] }))];
  const options = d.allSuppliers.filter(s => !shown.some(x => x.supplierId === s.id));
  return (
    <section aria-label="Supplier ratings" className="rounded-lg border p-4 space-y-2" style={card}>
      <h2 className="font-semibold text-white m-0">Suppliers: how did they do?</h2>
      <p className="text-xs m-0" style={muted}>Suppliers on this show&apos;s purchase orders and invoices are listed. Ratings show on the supplier&apos;s record.</p>
      {shown.map(s => <RateRow key={s.supplierId} name={s.name} ratings={s.ratings} busy={busy} onSave={x => act({ action: "rateSupplier", supplierId: s.supplierId, ...x })} />)}
      <div className="flex gap-2">
        <select aria-label="Add a supplier to rate" className={`${inp} flex-1 min-w-0`} style={inpStyle} value={pick} onChange={e => setPick(e.target.value)}>
          <option value="">Rate another supplier…</option>
          {options.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button type="button" disabled={!pick} className="text-sm px-3 rounded border disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "white" }}
          onClick={() => { const s = d.allSuppliers.find(x => x.id === Number(pick)); if (s) setExtra(e => [...e, { supplierId: s.id, name: s.name }]); setPick(""); }}>Add</button>
      </div>
    </section>
  );
}

function RateRow({ name, sub, ratings, withRebook, busy, onSave }: { name: string; sub?: string | null; ratings: Rating[]; withRebook?: boolean; busy: boolean; onSave: (x: { score: number; note: string; rebook?: string }) => Promise<boolean> }) {
  const mine = ratings.find(r => r.mine);
  const [score, setScore] = useState(mine?.score ?? 0);
  const [rebook, setRebook] = useState(mine?.rebook ?? "");
  const [note, setNote] = useState(mine?.note ?? "");
  const others = ratings.filter(r => !r.mine);
  const changed = score !== (mine?.score ?? 0) || note !== (mine?.note ?? "") || rebook !== (mine?.rebook ?? "");
  return (
    <div className="border-t pt-2 first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-white font-medium min-w-[10rem]">{name}{sub && <span className="font-normal text-xs" style={muted}> · {sub}</span>}</span>
        <span role="radiogroup" aria-label={`Rating for ${name}`} className="flex">
          {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" role="radio" aria-checked={score === n} aria-label={`${n} out of 5`} onClick={() => setScore(n)} className="text-lg px-0.5" style={{ color: n <= score ? "#fcd34d" : "var(--psg-card-border)" }}>★</button>)}
        </span>
        {withRebook && (
          <select aria-label={`Book ${name} again?`} className={inp} style={inpStyle} value={rebook} onChange={e => setRebook(e.target.value)}>
            <option value="">Book again?</option>{REBOOK.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        )}
        <input aria-label={`Note on ${name}`} placeholder="Note (optional)" className={`${inp} flex-1 min-w-[8rem]`} style={inpStyle} value={note} onChange={e => setNote(e.target.value)} />
        <button type="button" disabled={busy || !score || (withRebook && !rebook) || !changed} onClick={() => void onSave({ score, note, ...(withRebook ? { rebook } : {}) })} className="text-xs px-2.5 py-1.5 rounded text-white disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>{mine ? "Update" : "Save"}</button>
      </div>
      {others.length > 0 && (
        <ul className="m-0 mt-1 pl-0 list-none text-xs space-y-0.5" style={muted}>
          {others.map(r => <li key={r.id}><span className="text-yellow-300">★ {r.score}</span>{r.rebook && <span style={{ color: REBOOK_COLOUR[r.rebook] }}> · {REBOOK.find(x => x.key === r.rebook)?.label}</span>}{r.note ? ` · “${r.note}”` : ""} · {r.by}</li>)}
        </ul>
      )}
    </div>
  );
}
