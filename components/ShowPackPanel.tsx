"use client";

// Group H&S stage 7 (11 Dec 2026): a show's H&S pack on Productions › H&S (board 10). Risk assessments by
// phase (copied from the library or show-specific), then sign-off: written by the production manager →
// reviewed by PSG's competent person → countersigned by a director → read and signed by the company and
// crew. The same pack shows in Health & Safety › Show RAMS and CPPs. Part 2: the venues (their own RAMS,
// the pack sent to each), an outside consultant's uploaded RAMS, the whole pack as one PDF and the read list.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import SignaturePad from "@/components/SignaturePad";
import { BAND_COLOUR, BAND_LABEL, bandOf } from "@/lib/hsCore";
import { DISPLAY_LABEL, type DisplayStatus } from "@/lib/hsRaCore";
import { PACK_STATUS_LABEL, PHASES, type PhaseKey } from "@/lib/hsShowCore";
import { phasesFrom } from "@/lib/hsRaImportCore";
import { PhaseTicks } from "@/components/PhaseTicks";
import type { PackDetail } from "@/lib/hsShow";
import { ConsultantFiles, PackActions, ReadList, VenuesCard } from "@/components/ShowPackParts";
import { RaImportExcel } from "@/components/RaImportExcel";
import { CdmLetters } from "@/components/CdmLetters";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const day = (s: string | Date | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const good = { background: "#123B2C", color: "#7FE0A8" }, wait = { background: "#2A2410", color: "#F2C46B" }, draft = { background: "#1E2A55", color: "#C9D2F0" }, bad = { background: "#3A1820", color: "#FFB4A8" };

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(j.problems?.length > 1 ? `${j.error}\n\n${(j.problems as string[]).slice(1, 6).join("\n")}` : j.error ?? "That didn't work"); return null; }
  return j;
}

// How a phase reads overall: the least finished RA in it
const ORDER: DisplayStatus[] = ["to_write", "draft", "still_high", "review_due", "assessed", "signed", "archived"];
function phaseStatus(ras: { display: DisplayStatus }[]): DisplayStatus | null {
  if (!ras.length) return null;
  return ras.map(r => r.display).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0];
}
const statusStyle = (s: DisplayStatus) => (s === "signed" ? good : s === "assessed" ? wait : s === "draft" || s === "to_write" ? draft : bad);

function Score({ n, bands }: { n: number | null; bands: PackDetail["bands"] }) {
  if (!n) return null;
  const b = bandOf(n, bands), c = BAND_COLOUR[b];
  return <span className="inline-block text-center font-bold text-[11px] px-1.5 py-0.5" style={{ background: c.bg, color: c.fg }}>{n} {BAND_LABEL[b].toUpperCase()}</span>;
}

/** Show-specific: one new RA in a phase, opened to write. */
function AddRa({ d, phase, onClose, onDone }: { d: PackDetail; phase: string; onClose: () => void; onDone: (id: number) => void }) {
  const [ph, setPh] = useState(phase);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!title.trim()) return alertDialog("What's the activity?");
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${d.pack.id}/ras`, "POST", { phase: ph, title });
    setBusy(false);
    if (j) onDone(j.id);
  }
  return (
    <Modal title="Show-specific risk assessment" onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-xs font-semibold" style={muted}>Phase
          <select className={field + " mt-1"} style={fieldStyle} value={ph} onChange={e => setPh(e.target.value)}>
            {PHASES.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold" style={muted}>Activity
          <input className={field + " mt-1"} style={fieldStyle} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Quick change under the stage" />
        </label>
        <p className="text-xs m-0" style={muted}>It starts as a draft with the show&apos;s own ref. Write it for the show, then the pack goes for review.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>{busy ? "Adding…" : "Add and write it"}</button>
        </div>
      </div>
    </Modal>
  );
}

/** Tick any number of library RAs, each into one or more phases (one copy per phase), and copy them all in at once. */
function AddFromLibrary({ d, phase, onClose, onDone }: { d: PackDetail; phase: string; onClose: () => void; onDone: () => void }) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [phases, setPhases] = useState<Record<number, string[]>>(() => Object.fromEntries(d.library.map(l => [l.id, phasesFrom(l.phases, phase as PhaseKey)])));
  const [busy, setBusy] = useState(false);
  const toggle = (id: number) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const open = d.library.filter(l => !l.inPack);
  async function go() {
    if (!picked.size) return alertDialog("Tick at least one risk assessment");
    const none = d.library.find(l => picked.has(l.id) && !phases[l.id]?.length);
    if (none) return alertDialog(`Pick at least one phase for ${none.title}`);
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${d.pack.id}/ras`, "POST", { items: d.library.filter(l => picked.has(l.id)).flatMap(l => phases[l.id].map(ph => ({ libraryId: l.id, phase: ph }))) });
    setBusy(false);
    if (j) onDone();
  }
  return (
    <Modal title="Add from the library" onClose={onClose}>
      <div className="space-y-3">
        {d.library.length === 0 ? <p className="text-sm m-0" style={muted}>The library is empty.</p> : (
          <>
            <div className="flex gap-3 text-xs">
              <button type="button" className="text-blue-300 hover:underline bg-transparent" onClick={() => setPicked(new Set(open.map(l => l.id)))}>Tick all</button>
              <button type="button" className="text-blue-300 hover:underline bg-transparent" onClick={() => setPicked(new Set())}>Untick all</button>
            </div>
            <ul className="m-0 p-0 list-none max-h-96 overflow-y-auto">
              {d.library.map(l => (
                <li key={l.id} className="py-2 text-sm" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                  <label className="flex gap-2 items-start text-white">
                    <input type="checkbox" className="mt-1" checked={picked.has(l.id)} onChange={() => toggle(l.id)} />
                    <span className="flex-1">
                      {l.title}
                      <span className="block text-xs" style={muted}>{l.ref}{l.phases ? ` · ${l.phases}` : ""}{l.inPack ? " · already in this show (tick to add it to another phase)" : l.inDate ? " · signed, goes in signed" : l.ready ? " · review due: goes in as a draft" : " · not signed yet"}</span>
                    </span>
                  </label>
                  {picked.has(l.id) && (
                    <div className="mt-1.5 ml-6"><PhaseTicks compact value={phases[l.id] ?? []} onChange={v => setPhases(p => ({ ...p, [l.id]: v }))} /></div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="text-xs m-0" style={muted}>Each is copied in with the show&apos;s own ref, once for every phase ticked. Ones signed and in date in the library go in signed, ready to use; the rest go in as drafts to finish and sign for the show.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy || !picked.size} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Copying…" : `Copy ${picked.size || ""} into the show`.replace("  ", " ")}</button>
        </div>
      </div>
    </Modal>
  );
}

/** Tick any number of library method statements and copy them all into the show at once. */
function AddMsFromLibrary({ d, onClose, onDone }: { d: PackDetail; onClose: () => void; onDone: () => void }) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const toggle = (id: number) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  async function go() {
    if (!picked.size) return alertDialog("Tick at least one method statement");
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${d.pack.id}/methods`, "POST", { libraryIds: d.msLibrary.filter(l => picked.has(l.id)).map(l => l.id) });
    setBusy(false);
    if (j) onDone();
  }
  return (
    <Modal title="Method statements from the library" onClose={onClose}>
      <div className="space-y-3">
        {d.msLibrary.length === 0 ? <p className="text-sm m-0" style={muted}>The library has no method statements yet. Admins and the H&amp;S leads add them on Health &amp; Safety › Show RAMS and CPPs.</p> : (
          <>
            <div className="flex gap-3 text-xs">
              <button type="button" className="text-blue-300 hover:underline bg-transparent" onClick={() => setPicked(new Set(d.msLibrary.filter(l => !l.inPack).map(l => l.id)))}>Tick all</button>
              <button type="button" className="text-blue-300 hover:underline bg-transparent" onClick={() => setPicked(new Set())}>Untick all</button>
            </div>
            <ul className="m-0 p-0 list-none max-h-96 overflow-y-auto">
              {d.msLibrary.map(l => (
                <li key={l.id} className="py-2 text-sm" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                  <label className="flex gap-2 items-start text-white">
                    <input type="checkbox" className="mt-1" checked={picked.has(l.id)} disabled={l.inPack} onChange={() => toggle(l.id)} />
                    <span className="flex-1" style={l.inPack ? muted : undefined}>
                      {l.title}
                      <span className="block text-xs" style={muted}>{[l.phases, l.summary, l.inPack ? "already in this show" : null, l.status === "signed" ? "signed, goes in signed" : l.status === "review_due" ? "review due: goes in as a draft" : "not signed yet"].filter(Boolean).join(" · ")}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="text-xs m-0" style={muted}>Each is copied in on from the last (MS 2, MS 3…). Ones signed and in date in the library go in signed; the rest go in as drafts to change for the show, link to its risk assessments and sign off with the pack.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy || !picked.size} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Copying…" : `Copy ${picked.size || ""} into the show`.replace("  ", " ")}</button>
        </div>
      </div>
    </Modal>
  );
}

/** Where rehearsals are (name and address): on the Rehearsals phase and the pack's cover. */
function RehearsalRoom({ d, onDone }: { d: PackDetail; onDone: () => void }) {
  const [v, setV] = useState(d.pack.rehearsalRoom ?? "");
  const [busy, setBusy] = useState(false);
  const changed = v.trim() !== (d.pack.rehearsalRoom ?? "");
  async function save() {
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${d.pack.id}`, "PATCH", { rehearsalRoom: v });
    setBusy(false);
    if (j) onDone();
  }
  return (
    <div className="flex flex-wrap items-end gap-2 pb-1">
      <label className="block text-xs font-semibold flex-1 min-w-[220px]" style={muted}>Rehearsal room
        <input className={field + " mt-1"} style={fieldStyle} value={v} maxLength={300} onChange={e => setV(e.target.value)} placeholder="Where rehearsals are: name and address, e.g. [Rehearsal studio], [Street], [Town]" />
      </label>
      {changed && <button type="button" onClick={save} disabled={busy} className="px-3 py-1.5 text-xs font-bold" style={primary}>{busy ? "Saving…" : "Save"}</button>}
    </div>
  );
}

function NewMs({ packId, onClose, onDone }: { packId: number; onClose: () => void; onDone: (id: number) => void }) {
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!title.trim()) return alertDialog("What's the activity?");
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${packId}/methods`, "POST", { title });
    setBusy(false);
    if (j) onDone(j.id);
  }
  return (
    <Modal title="New method statement" onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-xs font-semibold" style={muted}>Activity
          <input className={field + " mt-1"} style={fieldStyle} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Set get-in and fit-up" />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>{busy ? "Adding…" : "Add and write it"}</button>
        </div>
      </div>
    </Modal>
  );
}

function SendBack({ packId, onClose, onDone }: { packId: number; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!note.trim()) return alertDialog("Say what needs checking");
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${packId}/sign`, "POST", { step: "send_back", note });
    setBusy(false);
    if (j) onDone();
  }
  return (
    <Modal title="Send it back to check" onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-xs font-semibold" style={muted}>What needs checking
          <textarea className={field + " mt-1"} style={fieldStyle} rows={4} value={note} onChange={e => setNote(e.target.value)} />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>Send back</button>
        </div>
      </div>
    </Modal>
  );
}

function Countersign({ d, onClose, onDone }: { d: PackDetail; onClose: () => void; onDone: () => void }) {
  const [sig, setSig] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  async function go() {
    if (d.high.length && !agree) return alertDialog("Agree the extra actions on the RAs still High after controls first");
    if (!sig) return alertDialog("Sign it first");
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${d.pack.id}/sign`, "POST", { step: "countersign", signature: sig, agreeHigh: agree });
    setBusy(false);
    if (j) onDone();
  }
  return (
    <Modal title="Countersign the H&S pack" onClose={onClose}>
      <div className="space-y-3">
        {d.high.length > 0 && (
          <div className="px-3 py-2 rounded text-sm" style={bad}>
            <p className="m-0 font-bold">Still HIGH after controls</p>
            <ul className="m-0 mt-1 pl-5">{d.high.map(h => <li key={h.id}><Link href={`/health-safety/risk-assessments/${h.id}`} className="underline">{h.ref} {h.title}</Link></li>)}</ul>
            <label className="flex items-start gap-2 mt-2 text-white"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-1" /> I&apos;ve read the extra actions on these and agree them</label>
          </div>
        )}
        <SignaturePad label="Director's signature" onChange={setSig} mine />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>{busy ? "Signing…" : "Countersign"}</button>
        </div>
      </div>
    </Modal>
  );
}

function Step({ n, title, who, children, state }: { n: number; title: string; who: React.ReactNode; children?: React.ReactNode; state: { label: string; style: React.CSSProperties } }) {
  return (
    <li className="flex flex-wrap items-start gap-3 py-2.5 border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
      <span className="w-6 h-6 shrink-0 rounded-full grid place-items-center text-xs font-bold" style={primary}>{n}</span>
      <div className="mr-auto min-w-[180px]">
        <p className="m-0 text-sm font-semibold text-white">{title}</p>
        <div className="text-xs mt-0.5" style={muted}>{who}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}<span className="text-xs font-bold px-2 py-0.5" style={state.style}>{state.label}</span></div>
    </li>
  );
}

function People({ d, onSaved }: { d: PackDetail; onSaved: () => void }) {
  const p = d.pack;
  const [f, setF] = useState({ consultant: p.consultant ?? "", competentUserId: p.competentUserId ? String(p.competentUserId) : "", competentName: p.competentName ?? "", competentQual: p.competentQual ?? "" });
  const [busy, setBusy] = useState(false);
  const changed = f.consultant !== (p.consultant ?? "") || f.competentUserId !== (p.competentUserId ? String(p.competentUserId) : "") || f.competentName !== (p.competentName ?? "") || f.competentQual !== (p.competentQual ?? "");
  async function save() {
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${p.id}`, "PATCH", { consultant: f.consultant, competentUserId: f.competentUserId || null, competentName: f.competentName, competentQual: f.competentQual });
    setBusy(false);
    if (j) onSaved();
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-3">
      <label className="block text-xs font-semibold" style={muted}>Competent person (reviews it)
        <select className={field + " mt-1"} style={fieldStyle} value={f.competentUserId} onChange={e => { const u = d.staff.find(s => String(s.id) === e.target.value); setF({ ...f, competentUserId: e.target.value, competentName: u ? u.name : f.competentName }); }}>
          <option value="">Not in the Hub / not picked</option>
          {d.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="block text-xs font-semibold" style={muted}>Their name as printed
        <input className={field + " mt-1"} style={fieldStyle} value={f.competentName} onChange={e => setF({ ...f, competentName: e.target.value })} placeholder="[Name]" />
      </label>
      <label className="block text-xs font-semibold" style={muted}>Qualification
        <input className={field + " mt-1"} style={fieldStyle} value={f.competentQual} onChange={e => setF({ ...f, competentQual: e.target.value })} placeholder="e.g. NEBOSH General Certificate" />
      </label>
      <label className="block text-xs font-semibold" style={muted}>Outside H&amp;S consultant (if any)
        <input className={field + " mt-1"} style={fieldStyle} value={f.consultant} onChange={e => setF({ ...f, consultant: e.target.value })} placeholder="None on this show" />
      </label>
      {changed && <div className="sm:col-span-2 lg:col-span-4 flex justify-end"><button type="button" onClick={save} disabled={busy} className="px-3 py-1.5 text-xs font-bold" style={primary}>{busy ? "Saving…" : "Save"}</button></div>}
    </div>
  );
}

export default function ShowPackPanel({ productionId, productionName }: { productionId: number; productionName: string }) {
  const [d, setD] = useState<PackDetail | null | undefined>(undefined);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<{ phase: string; lib: boolean } | null>(null);
  const [sendBack, setSendBack] = useState(false);
  const [newMs, setNewMs] = useState(false);
  const [msLib, setMsLib] = useState(false);
  const [countersign, setCountersign] = useState(false);
  const [busy, setBusy] = useState(false);
  const [readOpen, setReadOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const load = useCallback(() => fetch(`/api/productions/${productionId}/hs-pack`).then(r => (r.ok ? r.json() : null)).then(j => setD(j && "pack" in j && j.pack ? j : null)).catch(() => setD(null)), [productionId]);
  useEffect(() => { load(); }, [load]);
  const router = useRouter();
  const go = (id: number) => router.push(`/health-safety/risk-assessments/${id}`);

  async function start() {
    setBusy(true);
    const j = await send("/api/hs/show-packs", "POST", { productionId });
    setBusy(false);
    if (j) load();
  }
  async function step(s: "written" | "reviewed") {
    if (s === "reviewed" && !await confirmDialog("Mark the pack reviewed? It goes to the directors to countersign.")) return;
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${d!.pack.id}/sign`, "POST", { step: s });
    setBusy(false);
    if (j) load();
  }
  // A plan for a venue: copied from the latest plan if there is one (then changed for the venue), else from the template
  async function startCpp(tourStopId: number | null) {
    const from = [...d!.venues].reverse().find(v => v.cpp)?.cpp?.id ?? null;
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${d!.pack.id}/cpps`, "POST", { tourStopId, copyFromId: from });
    setBusy(false);
    if (j) router.push(`/health-safety/cpps/${j.id}`);
  }
  async function remove() {
    if (!await confirmDialog("Remove this show's H&S pack and all its risk assessments? This can't be undone.")) return;
    if (await send(`/api/hs/show-packs/${d!.pack.id}`, "DELETE")) load();
  }

  if (d === undefined) return null;
  if (d === null) return (
    <section className="rounded-lg border p-4 flex flex-wrap items-center gap-3" style={card} aria-label="Show H&S pack">
      <div className="mr-auto">
        <h2 className="text-base font-semibold text-white m-0">H&amp;S pack</h2>
        <p className="text-sm m-0 mt-1" style={muted}>Risk assessments by phase, signed off by PSG, for shows and events with no outside H&amp;S consultant.</p>
      </div>
      <button type="button" onClick={start} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>{busy ? "Starting…" : "Start the H&S pack"}</button>
    </section>
  );

  const p = d.pack;
  const st = p.status;
  return (
    <section className="space-y-4" aria-label="Show H&S pack">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h2 className="text-base font-semibold text-white m-0">H&amp;S pack</h2>
          <p className="text-sm m-0 mt-1" style={muted}>{productionName} · {p.consultant ? `outside H&S consultant: ${p.consultant}` : "no outside H&S consultant on this show"} · {p.company.name} · <Link href="/health-safety/show-rams" className="text-blue-300 hover:underline">Show RAMS and CPPs</Link></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PackActions d={d} onChanged={load} />
          <span className="text-xs font-bold px-2 py-1" style={st === "signed" ? good : st === "draft" ? draft : wait}>{PACK_STATUS_LABEL[st]}</span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border p-3" style={card}>
          <p className="text-xs font-bold uppercase m-0" style={muted}>Risk assessments</p>
          <p className="text-2xl font-bold text-white m-0">{d.counts.ras}</p>
          <p className="text-xs m-0" style={d.counts.high ? { color: "#FFB4A8" } : muted}>{d.counts.high ? `${d.counts.high} still High after controls` : "None still High after controls"}</p>
        </div>
        <div className="rounded-lg border p-3" style={card}>
          <p className="text-xs font-bold uppercase m-0" style={muted}>Method statements</p>
          <p className="text-2xl font-bold text-white m-0">{d.methods.length}</p>
          <p className="text-xs m-0" style={muted}>{(() => { const n = d.methods.filter(x => x.status === "review").length; return n ? `${n} with reviewer` : d.methods.length ? `${d.methods.filter(x => x.status === "signed").length} signed` : "None yet"; })()}</p>
        </div>
        <div className="rounded-lg border p-3" style={card}>
          <p className="text-xs font-bold uppercase m-0" style={muted}>CPP</p>
          <p className="text-2xl font-bold text-white m-0">{d.venues.filter(v => v.cpp).length} / {d.venues.length}</p>
          <p className="text-xs m-0" style={muted}>{d.venues.length ? `venues with a plan · ${d.venues.filter(v => v.cpp?.status === "signed").length} signed · ${d.venues.filter(v => v.sent === "sent").length} sent` : "Add the venue or tour stops"}</p>
        </div>
        <div className="rounded-lg border p-3" style={card}>
          <p className="text-xs font-bold uppercase m-0" style={muted}>Read and signed</p>
          <p className="text-2xl font-bold text-white m-0">{d.counts.read} / {d.counts.readers}</p>
          <p className="text-xs m-0" style={muted}>company and crew</p>
        </div>
      </div>

      {p.consultant && <ConsultantFiles d={d} onChanged={load} />}

      <div className="rounded-lg border p-4" style={card}>
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <h3 className="text-sm font-bold text-white m-0 mr-auto">Risk assessments by phase</h3>
          <button type="button" onClick={() => setAdding({ phase: "get_in", lib: true })} className="px-3 py-1 text-xs font-bold" style={outline}>+ Add from library</button>
          <button type="button" onClick={() => setAdding({ phase: "get_in", lib: false })} className="px-3 py-1 text-xs font-bold" style={outline}>+ Show-specific RA</button>
          <button type="button" onClick={() => setImporting(true)} className="px-3 py-1 text-xs font-bold" style={outline}>Import Excel or PDF</button>
        </div>
        <ul className="list-none m-0 p-0">
          {d.phases.map(ph => {
            const s = phaseStatus(ph.ras);
            const isOpen = open.has(ph.key);
            const kinds = [ph.ras.some(r => r.fromLibrary) && "From library", ph.ras.some(r => !r.fromLibrary) && "show-specific"].filter(Boolean).join(" + ");
            return (
              <li key={ph.key} className="border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(o => { const n = new Set(o); if (n.has(ph.key)) n.delete(ph.key); else n.add(ph.key); return n; })}
                  className="w-full flex flex-wrap items-center gap-3 py-2.5 text-left bg-transparent">
                  <span className="text-sm font-semibold text-white mr-auto">{ph.label}{ph.key === "rehearsals" ? <span className="block text-xs font-normal" style={muted}>{d.pack.rehearsalRoom ? `At ${d.pack.rehearsalRoom}` : "Rehearsal room not given yet"}</span> : ph.note && <span className="block text-xs font-normal" style={muted}>{ph.note}</span>}</span>
                  <span className="text-xs" style={muted}>{ph.ras.length} RA{ph.ras.length === 1 ? "" : "s"}{kinds ? ` · ${kinds.charAt(0).toUpperCase()}${kinds.slice(1)}` : ""}</span>
                  {s && <span className="text-xs font-bold px-2 py-0.5" style={statusStyle(s)}>{DISPLAY_LABEL[s]}</span>}
                  <span aria-hidden className="text-xs" style={muted}>{isOpen ? "▲" : "▼"}</span>
                </button>
                {isOpen && (
                  <div className="pb-3 pl-2 space-y-1.5">
                    {ph.key === "rehearsals" && <RehearsalRoom key={d.pack.rehearsalRoom ?? ""} d={d} onDone={load} />}
                    {ph.ras.length === 0 && <p className="text-xs m-0" style={muted}>None yet.</p>}
                    {ph.ras.map(r => (
                      <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <Link href={`/health-safety/risk-assessments/${r.id}`} className="text-white hover:underline mr-auto">{r.ref} · {r.title}</Link>
                        <Score n={r.after} bands={d.bands} />
                        <span className="text-xs font-bold px-2 py-0.5" style={statusStyle(r.display)}>{DISPLAY_LABEL[r.display]}</span>
                      </div>
                    ))}
                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={() => setAdding({ phase: ph.key, lib: true })} className="text-xs text-blue-300 hover:underline bg-transparent">+ From library</button>
                      <button type="button" onClick={() => setAdding({ phase: ph.key, lib: false })} className="text-xs text-blue-300 hover:underline bg-transparent">+ Show-specific</button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-lg border p-4" style={card}>
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <h3 className="text-sm font-bold text-white m-0 mr-auto">Method statements</h3>
          <button type="button" onClick={() => setMsLib(true)} className="px-3 py-1 text-xs font-bold" style={outline}>+ From library</button>
          <button type="button" onClick={() => setNewMs(true)} className="px-3 py-1 text-xs font-bold" style={outline}>+ Method statement</button>
        </div>
        {d.methods.length === 0 ? <p className="text-sm m-0" style={muted}>None yet: add one for each sequence of work (get-in and fit-up, flying, get-out…).</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase" style={muted}><th className="py-2 pr-3">Sequence</th><th className="py-2 pr-3">Linked RAs</th><th className="py-2">Status</th></tr></thead>
              <tbody>
                {d.methods.map(x => (
                  <tr key={x.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="py-2 pr-3"><Link href={`/health-safety/method-statements/${x.id}`} className="text-white font-semibold hover:underline">MS {x.number} · {x.title}</Link>{x.summary && <span className="block text-xs" style={muted}>{x.summary}</span>}</td>
                    <td className="py-2 pr-3" style={muted}>{x.linked.length ? x.linked.join(", ") : "—"}</td>
                    <td className="py-2"><span className="text-xs font-bold px-2 py-0.5" style={x.status === "signed" ? good : x.status === "draft" ? draft : wait}>{x.status === "review" ? "With reviewer" : PACK_STATUS_LABEL[x.status]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <VenuesCard d={d} busy={busy} startCpp={startCpp} onChanged={load} />

      <CdmLetters packId={p.id} />

      <div className="rounded-lg border p-4" style={card}>
        <h3 className="text-sm font-bold text-white m-0">Sign-off</h3>
        <People key={`${p.competentUserId}-${p.competentName}-${p.competentQual}-${p.consultant}`} d={d} onSaved={load} />
        {p.reviewNote && !p.writtenAt && <p className="text-sm m-0 mt-3 px-3 py-2 rounded" style={bad}>Sent back to check: {p.reviewNote}</p>}
        <ol className="list-none m-0 p-0 mt-3">
          <Step n={1} title="Written by the production manager" who={p.writtenAt ? `${p.writtenName ?? "—"} · ${day(p.writtenAt)}` : d.problems.length ? `${d.problems.length} thing${d.problems.length === 1 ? "" : "s"} to finish: ${d.problems[0]}` : "Ready to mark written"}
            state={p.writtenAt ? { label: "Done", style: good } : { label: "Open", style: draft }}>
            {!p.writtenAt && <button type="button" onClick={() => step("written")} disabled={busy || d.problems.length > 0} className="px-3 py-1 text-xs font-bold disabled:opacity-50" style={primary}>Mark written</button>}
          </Step>
          <Step n={2} title="Reviewed by PSG's competent person" who={p.reviewedAt ? `${p.reviewedName ?? "—"} · ${day(p.reviewedAt)}` : `${p.competentName ?? "[Competent person]"} · ${p.competentQual ?? "qualification to add"}`}
            state={p.reviewedAt ? { label: "Done", style: good } : p.writtenAt ? { label: "Waiting", style: wait } : { label: "Not yet", style: draft }}>
            {p.writtenAt && !p.reviewedAt && d.me.review && <>
              <button type="button" onClick={() => setSendBack(true)} className="px-3 py-1 text-xs font-bold" style={outline}>Send back</button>
              <button type="button" onClick={() => step("reviewed")} disabled={busy} className="px-3 py-1 text-xs font-bold" style={primary}>Mark reviewed</button>
            </>}
          </Step>
          <Step n={3} title="Countersigned by a director" who={p.counterAt ? `${p.counterName ?? "—"} · ${day(p.counterAt)}${p.highAgreed ? " · agreed the extra actions on High RAs" : ""}` : d.high.length ? `${d.high.length} RA${d.high.length === 1 ? "" : "s"} still High: the director agrees the extra actions first` : "A director (an admin)"}
            state={p.counterAt ? { label: "Done", style: good } : p.reviewedAt ? { label: "Waiting", style: wait } : { label: "Not yet", style: draft }}>
            {p.reviewedAt && !p.counterAt && d.me.admin && <button type="button" onClick={() => setCountersign(true)} className="px-3 py-1 text-xs font-bold" style={primary}>Countersign</button>}
          </Step>
          <Step n={4} title="Read and signed by the company and crew" who={`${d.counts.read} of ${d.counts.readers} signed${d.counts.readers ? "" : " · crew booked on the show and the show's team come in when it's countersigned"}`}
            state={!p.counterAt ? { label: "Not yet", style: draft } : d.counts.readers && d.counts.read === d.counts.readers ? { label: "Done", style: good } : { label: "Open", style: wait }}>
            <button type="button" aria-expanded={readOpen} onClick={() => setReadOpen(o => !o)} className="px-3 py-1 text-xs font-bold" style={outline}>{readOpen ? "Close" : "Read list"}</button>
          </Step>
        </ol>
        {readOpen && <ReadList d={d} onChanged={load} />}
        <p className="text-xs m-0 mt-3" style={muted}>Changing any of the pack&apos;s risk assessments, method statements or uploaded RAMS takes the sign-off off: it&apos;s written, reviewed and countersigned again as it stands, then read and signed again.</p>
      </div>

      {d.me.hsEditor && <p className="text-xs m-0 text-right"><button type="button" onClick={remove} className="text-red-300 hover:underline bg-transparent">Remove the H&amp;S pack</button></p>}

      {adding && !adding.lib && <AddRa d={d} phase={adding.phase} onClose={() => setAdding(null)} onDone={go} />}
      {adding?.lib && <AddFromLibrary d={d} phase={adding.phase} onClose={() => setAdding(null)} onDone={() => { setAdding(null); load(); }} />}
      {importing && <RaImportExcel target="pack" packId={p.id} onClose={() => setImporting(false)} onDone={load} />}
      {msLib && <AddMsFromLibrary d={d} onClose={() => setMsLib(false)} onDone={() => { setMsLib(false); load(); }} />}
      {newMs && <NewMs packId={p.id} onClose={() => setNewMs(false)} onDone={id => router.push(`/health-safety/method-statements/${id}`)} />}
      {sendBack && <SendBack packId={p.id} onClose={() => setSendBack(false)} onDone={() => { setSendBack(false); load(); }} />}
      {countersign && <Countersign d={d} onClose={() => setCountersign(false)} onDone={() => { setCountersign(false); load(); }} />}
    </section>
  );
}
