"use client";

// Group H&S (11 Dec 2026): a library method statement. The sequence and what it usually needs, written
// once; shows copy it into their pack (Productions › H&S › Method statements › From library) and change
// it there, where it's linked to the show's RAs. Its own sign-off (11 Dec): written → countersigned by a
// director, review in 12 months; signed and in date, it goes into shows signed.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { Modal } from "@/components/Modal";
import SignaturePad from "@/components/SignaturePad";
import { MS_LIB_STATUS_LABEL } from "@/lib/hsShowCore";
import { msLibraryProblems, type MsStep } from "@/lib/hsShowCore";
import type { MsLibraryDetail } from "@/lib/hsMsLibrary";
import { StepRow } from "../../[id]/MsEditorView";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(j.error ?? "That didn't work"); return null; }
  return j;
}

const good = { background: "#123B2C", color: "#7FE0A8" }, wait = { background: "#2A2410", color: "#F2C46B" }, draft = { background: "#1E2A55", color: "#C9D2F0" };
const day = (s: string | Date | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

function Signoff({ d, saved, problems, onDone }: { d: MsLibraryDetail; saved: boolean; problems: string[]; onDone: () => void }) {
  const m = d.ms;
  const [busy, setBusy] = useState(false);
  const [signing, setSigning] = useState(false);
  const [sig, setSig] = useState<string | null>(null);
  async function step(body: Record<string, unknown>) {
    setBusy(true);
    const j = await send(`/api/hs/ms-library/${m.id}/sign`, "POST", body);
    setBusy(false);
    if (j) { setSigning(false); onDone(); }
  }
  const rows = [
    { n: 1, title: "Written", who: m.writtenAt ? `${m.writtenName ?? "—"} · ${day(m.writtenAt)}` : problems.length ? `To finish: ${problems[0]}` : "An admin or H&S lead marks it written",
      state: m.writtenAt ? { label: "Done", style: good } : { label: "Open", style: draft },
      action: !m.writtenAt && d.me.edit && <button type="button" disabled={busy || !saved || problems.length > 0} onClick={() => step({ step: "written" })} className="px-3 py-1 text-xs font-bold disabled:opacity-50" style={primary}>Mark written</button> },
    { n: 2, title: "Countersigned", who: m.counterAt ? `${m.counterName ?? "—"} · ${day(m.counterAt)}${m.reviewDue ? ` · review by ${day(m.reviewDue)}` : ""}` : "A director (an admin)",
      state: m.status === "review_due" ? { label: "Review due", style: wait } : m.counterAt ? { label: "Done", style: good } : m.writtenAt ? { label: "Waiting", style: wait } : { label: "Not yet", style: draft },
      action: m.writtenAt && !m.counterAt && d.me.admin && <button type="button" disabled={!saved} onClick={() => setSigning(true)} className="px-3 py-1 text-xs font-bold disabled:opacity-50" style={primary}>Countersign</button> },
  ];
  return (
    <section className="rounded-lg border p-4" style={card} aria-labelledby="msl-sign">
      <h3 id="msl-sign" className="text-sm font-bold text-white m-0">Sign-off</h3>
      <p className="text-xs m-0 mt-1" style={muted}>Signed and in date, it goes into shows already signed. Changing it takes the sign-off off.</p>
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
      {signing && (
        <Modal title="Countersign the library method statement" onClose={() => setSigning(false)}>
          <div className="space-y-3">
            <SignaturePad label="Director's signature" onChange={setSig} mine />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setSigning(false)} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button><button type="button" disabled={busy || !sig} onClick={() => step({ step: "countersign", signature: sig })} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Signing…" : "Countersign"}</button></div>
          </div>
        </Modal>
      )}
    </section>
  );
}

export default function MsLibraryView({ data }: { data: MsLibraryDetail }) {
  const router = useRouter();
  const m = data.ms, edit = data.me.edit;
  const initial = useMemo(() => JSON.stringify({ title: m.title, summary: m.summary ?? "", phases: m.phases ?? "", steps: m.steps, ppe: m.ppe ?? "", equipment: m.equipment ?? "", tickets: m.tickets ?? "" }), [m]);
  const [f, setF] = useState(() => JSON.parse(initial) as { title: string; summary: string; phases: string; steps: MsStep[]; ppe: string; equipment: string; tickets: string });
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(f) !== initial;
  const back = "/health-safety/show-rams";
  const setStep = (i: number, s: MsStep) => setF(x => ({ ...x, steps: x.steps.map((y, j) => (j === i ? s : y)) }));
  const move = (i: number, dir: -1 | 1) => setF(x => { const s = [...x.steps]; [s[i], s[i + dir]] = [s[i + dir], s[i]]; return { ...x, steps: s }; });

  async function save() {
    if (m.writtenAt && !await confirmDialog("Saving a change takes its sign-off off: it's marked written and countersigned again. Shows that already copied it keep their copy. Save?")) return;
    setBusy(true);
    const j = await send(`/api/hs/ms-library/${m.id}`, "PUT", f);
    setBusy(false);
    if (j) router.refresh();
  }
  async function remove() {
    if (!await confirmDialog(`Take "${m.title}" out of the library? Shows that copied it keep their own copy.`)) return;
    if (await send(`/api/hs/ms-library/${m.id}`, "DELETE")) router.push(back);
  }
  const ro = !edit;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0">
          <p className="text-xs m-0" style={muted}><Link href={back} className="text-blue-300 hover:underline">Show RAMS and CPPs</Link> › Library of method statements</p>
          <h2 className="text-xl font-bold text-white m-0 mt-1">Library method statement · {f.title || "Untitled"}</h2>
          <p className="text-sm m-0 mt-1" style={muted}><span className="text-xs font-bold px-2 py-0.5 mr-2" style={m.status === "signed" ? good : m.status === "draft" ? draft : wait}>{MS_LIB_STATUS_LABEL[m.status]}</span>{data.used ? `Copied into ${data.used} show${data.used === 1 ? "" : "s"}` : "Not copied into a show yet"}{m.updatedName ? ` · last changed by ${m.updatedName}` : ""}</p>
        </div>
        {edit && <button type="button" onClick={save} disabled={busy || !dirty} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Saving…" : dirty ? "Save" : "Saved"}</button>}
      </div>
      <p className="text-xs m-0 px-3 py-2 rounded" style={{ background: "#1E2A55", color: "#C9D2F0" }}>Shows copy this into their pack, where it&apos;s linked to the show&apos;s risk assessments. Signed and in date, it goes in signed; otherwise as a draft to sign off with the show. Changing it here doesn&apos;t change copies already made.</p>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <section className="rounded-lg border p-4" style={card} aria-labelledby="msl-seq">
          <h3 id="msl-seq" className="text-sm font-bold text-white m-0">Sequence</h3>
          {ro ? (
            <ol className="m-0 mt-2 pl-5 text-sm text-white space-y-2">
              {f.steps.map((s, i) => <li key={i}><span className="font-semibold">{s.title}</span>{s.who ? <span style={muted}> · {s.who}</span> : null}{s.detail ? <span className="block whitespace-pre-line" style={muted}>{s.detail}</span> : null}</li>)}
            </ol>
          ) : (
            <ol className="list-none m-0 p-0 mt-1">
              {f.steps.map((s, i) => <StepRow key={i} s={s} i={i} last={i === f.steps.length - 1} onChange={v => setStep(i, v)} onMove={dir => move(i, dir)} onRemove={() => setF(x => ({ ...x, steps: x.steps.filter((_, j) => j !== i) }))} />)}
            </ol>
          )}
          {f.steps.length === 0 && <p className="text-sm m-0 mt-2" style={muted}>No steps yet.{edit ? " Add them in the order they happen." : ""}</p>}
          {edit && <button type="button" onClick={() => setF(x => ({ ...x, steps: [...x.steps, { title: "", detail: "", who: "" }] }))} className="mt-3 px-3 py-1 text-xs font-bold" style={outline}>+ Add step</button>}
        </section>

        <div className="space-y-4">
          <section className="rounded-lg border p-4 space-y-3" style={card} aria-labelledby="msl-covers">
            <h3 id="msl-covers" className="text-sm font-bold text-white m-0">Covers</h3>
            <label className="block text-xs font-semibold" style={muted}>Activity<input readOnly={ro} className={field + " mt-1"} style={fieldStyle} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></label>
            <label className="block text-xs font-semibold" style={muted}>In short<input readOnly={ro} className={field + " mt-1"} style={fieldStyle} value={f.summary} onChange={e => setF({ ...f, summary: e.target.value })} placeholder="e.g. Unload, flats, trucks, flying pieces, floor" /></label>
            <label className="block text-xs font-semibold" style={muted}>Usually used in<input readOnly={ro} className={field + " mt-1"} style={fieldStyle} value={f.phases} onChange={e => setF({ ...f, phases: e.target.value })} placeholder="e.g. Get-in, get-out" /></label>
            <label className="block text-xs font-semibold" style={muted}>PPE<input readOnly={ro} className={field + " mt-1"} style={fieldStyle} value={f.ppe} onChange={e => setF({ ...f, ppe: e.target.value })} placeholder="e.g. Safety boots, gloves; hard hats when flying" /></label>
            <label className="block text-xs font-semibold" style={muted}>Equipment<input readOnly={ro} className={field + " mt-1"} style={fieldStyle} value={f.equipment} onChange={e => setF({ ...f, equipment: e.target.value })} placeholder="e.g. Tower, pallet truck, tail-lift" /></label>
            <label className="block text-xs font-semibold" style={muted}>Tickets needed<input readOnly={ro} className={field + " mt-1"} style={fieldStyle} value={f.tickets} onChange={e => setF({ ...f, tickets: e.target.value })} placeholder="e.g. PASMA for towers" /></label>
          </section>
          <Signoff key={`${m.writtenAt}-${m.counterAt}`} d={data} saved={!dirty} problems={msLibraryProblems({ title: f.title, steps: f.steps.filter(s => s.title || s.detail || s.who), ppe: f.ppe })} onDone={() => router.refresh()} />
          {edit && <p className="text-xs m-0 text-right"><button type="button" onClick={remove} className="text-red-300 hover:underline bg-transparent">Take it out of the library</button></p>}
        </div>
      </div>
    </div>
  );
}
