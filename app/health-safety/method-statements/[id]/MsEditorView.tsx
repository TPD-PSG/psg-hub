"use client";

// Group H&S stage 7 (11 Dec 2026): a method statement (board 12). The sequence (what happens, who does
// it), what it covers (the pack's RAs it follows, PPE, equipment, tickets) and its sign-off: written →
// reviewed by PSG's competent person → countersigned by a director. Saving a change takes the sign-off off.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import SignaturePad from "@/components/SignaturePad";
import { PACK_STATUS_LABEL, PHASES, msProblems, type MsStep } from "@/lib/hsShowCore";
import type { MsDetail } from "@/lib/hsShowMs";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const day = (s: string | Date | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const good = { background: "#123B2C", color: "#7FE0A8" }, wait = { background: "#2A2410", color: "#F2C46B" }, draft = { background: "#1E2A55", color: "#C9D2F0" };

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(j.error ?? "That didn't work"); return null; }
  return j;
}

export function StepRow({ s, i, last, onChange, onMove, onRemove }: { s: MsStep; i: number; last: boolean; onChange: (s: MsStep) => void; onMove: (d: -1 | 1) => void; onRemove: () => void }) {
  return (
    <li className="flex gap-3 py-3 border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
      <span className="w-6 h-6 shrink-0 rounded-full grid place-items-center text-xs font-bold mt-1" style={primary}>{i + 1}</span>
      <div className="flex-1 grid gap-2 sm:grid-cols-[1fr_200px]">
        <input aria-label={`Step ${i + 1}`} className={field} style={fieldStyle} value={s.title} onChange={e => onChange({ ...s, title: e.target.value })} placeholder="e.g. Unload" />
        <input aria-label={`Step ${i + 1}: who`} className={field} style={fieldStyle} value={s.who} onChange={e => onChange({ ...s, who: e.target.value })} placeholder="Who, e.g. Crew chief" />
        <textarea aria-label={`Step ${i + 1}: what happens`} className={field + " sm:col-span-2"} style={fieldStyle} rows={2} value={s.detail} onChange={e => onChange({ ...s, detail: e.target.value })} placeholder="What happens, in order" />
      </div>
      <div className="flex flex-col gap-1 text-xs">
        <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => onMove(-1)} className="px-1.5 disabled:opacity-30" style={muted}>▲</button>
        <button type="button" aria-label="Move down" disabled={last} onClick={() => onMove(1)} className="px-1.5 disabled:opacity-30" style={muted}>▼</button>
        <button type="button" aria-label="Remove step" onClick={onRemove} className="px-1.5 text-red-300">✕</button>
      </div>
    </li>
  );
}

function Signoff({ d, saved, onDone }: { d: MsDetail; saved: boolean; onDone: () => void }) {
  const m = d.ms;
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState(false);
  const [note, setNote] = useState("");
  const [signing, setSigning] = useState(false);
  const [sig, setSig] = useState<string | null>(null);
  async function step(body: Record<string, unknown>) {
    setBusy(true);
    const j = await send(`/api/hs/method-statements/${m.id}/sign`, "POST", body);
    setBusy(false);
    if (j) { setBack(false); setSigning(false); onDone(); }
  }
  const rows = [
    { n: 1, title: "Written", who: m.writtenAt ? `${m.writtenName ?? "—"} · ${day(m.writtenAt)}` : d.problems.length ? `To finish: ${d.problems[0]}` : "Ready to mark written", state: m.writtenAt ? { label: "Done", style: good } : { label: "Open", style: draft },
      action: !m.writtenAt && <button type="button" disabled={busy || !saved || d.problems.length > 0} onClick={() => step({ step: "written" })} className="px-3 py-1 text-xs font-bold disabled:opacity-50" style={primary}>Mark written</button> },
    { n: 2, title: "Reviewed", who: m.reviewedAt ? `${m.reviewedName ?? "—"} · ${day(m.reviewedAt)}` : `${m.pack.competentName ?? "[Competent person]"} · ${m.pack.competentQual ?? "qualification to add"}`, state: m.reviewedAt ? { label: "Done", style: good } : m.writtenAt ? { label: "Waiting", style: wait } : { label: "Not yet", style: draft },
      action: m.writtenAt && !m.reviewedAt && d.me.review && <><button type="button" onClick={() => setBack(true)} className="px-3 py-1 text-xs font-bold" style={outline}>Send back</button><button type="button" disabled={busy} onClick={() => step({ step: "reviewed" })} className="px-3 py-1 text-xs font-bold" style={primary}>Mark reviewed</button></> },
    { n: 3, title: "Countersigned", who: m.counterAt ? `${m.counterName ?? "—"} · ${day(m.counterAt)}` : "A director (an admin)", state: m.counterAt ? { label: "Done", style: good } : m.reviewedAt ? { label: "Waiting", style: wait } : { label: "Not yet", style: draft },
      action: m.reviewedAt && !m.counterAt && d.me.admin && <button type="button" onClick={() => setSigning(true)} className="px-3 py-1 text-xs font-bold" style={primary}>Countersign</button> },
  ];
  return (
    <section className="rounded-lg border p-4" style={card} aria-labelledby="ms-sign">
      <h3 id="ms-sign" className="text-sm font-bold text-white m-0">Sign-off</h3>
      {m.reviewNote && !m.writtenAt && <p className="text-sm m-0 mt-2 px-3 py-2 rounded" style={{ background: "#3A1820", color: "#FFB4A8" }}>Sent back to check: {m.reviewNote}</p>}
      {!saved && <p className="text-xs m-0 mt-2" style={{ color: "#F2C46B" }}>Save your changes first.</p>}
      <ol className="list-none m-0 p-0 mt-2">
        {rows.map(r => (
          <li key={r.n} className="flex flex-wrap items-start gap-3 py-2.5 border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
            <span className="w-6 h-6 shrink-0 rounded-full grid place-items-center text-xs font-bold" style={primary}>{r.n}</span>
            <div className="mr-auto min-w-[140px]"><p className="m-0 text-sm font-semibold text-white">{r.title}</p><p className="m-0 text-xs mt-0.5" style={muted}>{r.who}</p></div>
            <div className="flex flex-wrap items-center gap-2">{r.action}<span className="text-xs font-bold px-2 py-0.5" style={r.state.style}>{r.state.label}</span></div>
          </li>
        ))}
      </ol>
      {back && (
        <Modal title="Send it back to check" onClose={() => setBack(false)}>
          <div className="space-y-3">
            <label className="block text-xs font-semibold" style={muted}>What needs checking<textarea className={field + " mt-1"} style={fieldStyle} rows={4} value={note} onChange={e => setNote(e.target.value)} /></label>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setBack(false)} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button><button type="button" disabled={busy} onClick={() => step({ step: "send_back", note })} className="px-3 py-1.5 text-sm font-bold" style={primary}>Send back</button></div>
          </div>
        </Modal>
      )}
      {signing && (
        <Modal title="Countersign the method statement" onClose={() => setSigning(false)}>
          <div className="space-y-3">
            <SignaturePad label="Director's signature" onChange={setSig} mine />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setSigning(false)} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button><button type="button" disabled={busy || !sig} onClick={() => step({ step: "countersign", signature: sig })} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>Countersign</button></div>
          </div>
        </Modal>
      )}
    </section>
  );
}

export default function MsEditorView({ data }: { data: MsDetail }) {
  const router = useRouter();
  const m = data.ms;
  const initial = useMemo(() => JSON.stringify({ title: m.title, summary: m.summary ?? "", steps: m.steps, raIds: m.raIds, ppe: m.ppe ?? "", equipment: m.equipment ?? "", tickets: m.tickets ?? "" }), [m]);
  const [f, setF] = useState(() => JSON.parse(initial) as { title: string; summary: string; steps: MsStep[]; raIds: number[]; ppe: string; equipment: string; tickets: string });
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(f) !== initial;
  const problems = msProblems({ title: f.title, steps: f.steps.filter(s => s.title || s.detail || s.who), raIds: f.raIds, ppe: f.ppe });
  const back = `/productions/${m.pack.productionId}?section=hs`;

  const setStep = (i: number, s: MsStep) => setF(x => ({ ...x, steps: x.steps.map((y, j) => (j === i ? s : y)) }));
  const move = (i: number, dir: -1 | 1) => setF(x => { const s = [...x.steps]; [s[i], s[i + dir]] = [s[i + dir], s[i]]; return { ...x, steps: s }; });
  const toggleRa = (id: number) => setF(x => ({ ...x, raIds: x.raIds.includes(id) ? x.raIds.filter(r => r !== id) : [...x.raIds, id] }));

  async function save() {
    if (m.writtenAt && !await confirmDialog("Saving a change takes its sign-off off (and the show pack's): it's written, reviewed and countersigned again. Save?")) return;
    setBusy(true);
    const j = await send(`/api/hs/method-statements/${m.id}`, "PUT", f);
    setBusy(false);
    if (j) router.refresh();
  }
  async function remove() {
    if (!await confirmDialog(`Remove MS ${m.number} ${m.title}? This can't be undone.`)) return;
    if (await send(`/api/hs/method-statements/${m.id}`, "DELETE")) router.push(back);
  }
  async function toLibrary() {
    if (dirty) return alertDialog("Save your changes first");
    if (!await confirmDialog(`Save "${m.title}" to the library of method statements? Its steps, PPE, equipment and tickets go in; the links to this show's RAs and its sign-off don't.`)) return;
    const j = await send(`/api/hs/method-statements/${m.id}/to-library`, "POST");
    if (j) router.push(`/health-safety/method-statements/library/${j.id}`);
  }
  async function pdf() {
    const { buildMsPdf } = await import("@/lib/hsMsPdf");
    const doc = await buildMsPdf({ ...data, ms: { ...m, ...f, summary: f.summary || null, ppe: f.ppe || null, equipment: f.equipment || null, tickets: f.tickets || null } }, m.pack.production.name);
    doc.save(`MS ${m.number} ${f.title}.pdf`.replace(/[\\/:*?"<>|]/g, " "));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0">
          <p className="text-xs m-0" style={muted}><Link href={back} className="text-blue-300 hover:underline">{m.pack.production.name} H&amp;S pack</Link></p>
          <h2 className="text-xl font-bold text-white m-0 mt-1">Method statement · {f.title || "Untitled"}</h2>
          <p className="text-sm m-0 mt-1" style={muted}>{m.pack.production.name} · MS {m.number} · <span className="text-xs font-bold px-2 py-0.5" style={m.status === "signed" ? good : m.status === "draft" ? draft : wait}>{PACK_STATUS_LABEL[m.status]}</span></p>
        </div>
        {data.me.editLibrary && <button type="button" onClick={toLibrary} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Save to library</button>}
        <button type="button" onClick={pdf} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Export PDF</button>
        <button type="button" onClick={save} disabled={busy || !dirty} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Saving…" : dirty ? "Save" : "Saved"}</button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <section className="rounded-lg border p-4" style={card} aria-labelledby="ms-seq">
          <h3 id="ms-seq" className="text-sm font-bold text-white m-0">Sequence</h3>
          <ol className="list-none m-0 p-0 mt-1">
            {f.steps.map((s, i) => <StepRow key={i} s={s} i={i} last={i === f.steps.length - 1} onChange={v => setStep(i, v)} onMove={dir => move(i, dir)} onRemove={() => setF(x => ({ ...x, steps: x.steps.filter((_, j) => j !== i) }))} />)}
          </ol>
          {f.steps.length === 0 && <p className="text-sm m-0 mt-2" style={muted}>No steps yet. Add them in the order they happen.</p>}
          <button type="button" onClick={() => setF(x => ({ ...x, steps: [...x.steps, { title: "", detail: "", who: "" }] }))} className="mt-3 px-3 py-1 text-xs font-bold" style={outline}>+ Add step</button>
          {problems.length > 0 && <ul className="text-xs m-0 mt-3 pl-5" style={{ color: "#F2C46B" }}>{problems.map(p => <li key={p}>{p}</li>)}</ul>}
        </section>

        <div className="space-y-4">
          <section className="rounded-lg border p-4 space-y-3" style={card} aria-labelledby="ms-covers">
            <h3 id="ms-covers" className="text-sm font-bold text-white m-0">Covers</h3>
            <label className="block text-xs font-semibold" style={muted}>Activity<input className={field + " mt-1"} style={fieldStyle} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></label>
            <label className="block text-xs font-semibold" style={muted}>In short<input className={field + " mt-1"} style={fieldStyle} value={f.summary} onChange={e => setF({ ...f, summary: e.target.value })} placeholder="e.g. Unload, flats, trucks, flying pieces, floor" /></label>
            <fieldset className="m-0 p-0 border-0">
              <legend className="text-xs font-semibold" style={muted}>Linked RAs</legend>
              {data.ras.length === 0 && <p className="text-xs m-0 mt-1" style={muted}>The pack has no risk assessments yet.</p>}
              {PHASES.map(ph => {
                const ras = data.ras.filter(r => r.phase === ph.key);
                if (!ras.length) return null;
                return (
                  <div key={ph.key} className="mt-1.5">
                    <p className="text-[11px] uppercase font-bold m-0" style={muted}>{ph.label}</p>
                    {ras.map(r => <label key={r.id} className="flex items-start gap-2 text-sm text-white"><input type="checkbox" className="mt-1" checked={f.raIds.includes(r.id)} onChange={() => toggleRa(r.id)} /> {r.short} {r.title}</label>)}
                  </div>
                );
              })}
            </fieldset>
            <label className="block text-xs font-semibold" style={muted}>PPE<input className={field + " mt-1"} style={fieldStyle} value={f.ppe} onChange={e => setF({ ...f, ppe: e.target.value })} placeholder="e.g. Safety boots, gloves; hard hats when flying" /></label>
            <label className="block text-xs font-semibold" style={muted}>Equipment<input className={field + " mt-1"} style={fieldStyle} value={f.equipment} onChange={e => setF({ ...f, equipment: e.target.value })} placeholder="e.g. Tower, pallet truck, tail-lift" /></label>
            <label className="block text-xs font-semibold" style={muted}>Tickets needed<input className={field + " mt-1"} style={fieldStyle} value={f.tickets} onChange={e => setF({ ...f, tickets: e.target.value })} placeholder="e.g. PASMA for towers" /></label>
          </section>
          <Signoff key={`${m.writtenAt}-${m.reviewedAt}-${m.counterAt}`} d={data} saved={!dirty} onDone={() => router.refresh()} />
          <p className="text-xs m-0 text-right"><button type="button" onClick={remove} className="text-red-300 hover:underline bg-transparent">Remove this method statement</button></p>
        </div>
      </div>
    </div>
  );
}
