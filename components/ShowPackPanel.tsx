"use client";

// Group H&S stage 7 (11 Dec 2026): a show's H&S pack on Productions › H&S (board 10). Risk assessments by
// phase (copied from the library or show-specific), then sign-off: written by the production manager →
// reviewed by PSG's competent person → countersigned by a director → read and signed by the company and
// crew. The same pack shows in Health & Safety › Show RAMS and CPPs.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import SignaturePad from "@/components/SignaturePad";
import { BAND_COLOUR, BAND_LABEL, bandOf } from "@/lib/hsCore";
import { DISPLAY_LABEL, type DisplayStatus } from "@/lib/hsRaCore";
import { PACK_STATUS_LABEL, PHASES } from "@/lib/hsShowCore";
import type { PackDetail } from "@/lib/hsShow";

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

function AddRa({ d, phase, fromLibrary, onClose, onDone }: { d: PackDetail; phase: string; fromLibrary: boolean; onClose: () => void; onDone: (id: number) => void }) {
  const [ph, setPh] = useState(phase);
  const [lib, setLib] = useState(d.library[0] ? String(d.library[0].id) : "");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (fromLibrary && !lib) return alertDialog("Pick a risk assessment from the library");
    if (!fromLibrary && !title.trim()) return alertDialog("What's the activity?");
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${d.pack.id}/ras`, "POST", fromLibrary ? { phase: ph, libraryId: Number(lib) } : { phase: ph, title });
    setBusy(false);
    if (j) onDone(j.id);
  }
  const picked = d.library.find(l => String(l.id) === lib);
  return (
    <Modal title={fromLibrary ? "Add from the library" : "Show-specific risk assessment"} onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-xs font-semibold" style={muted}>Phase
          <select className={field + " mt-1"} style={fieldStyle} value={ph} onChange={e => setPh(e.target.value)}>
            {PHASES.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </label>
        {fromLibrary ? (
          <label className="block text-xs font-semibold" style={muted}>Library risk assessment
            <select className={field + " mt-1"} style={fieldStyle} value={lib} onChange={e => setLib(e.target.value)}>
              {d.library.length === 0 && <option value="">The library is empty</option>}
              {d.library.map(l => <option key={l.id} value={l.id}>{l.title}{l.phases ? ` (${l.phases})` : ""}{l.ready ? "" : " · not signed yet"}</option>)}
            </select>
          </label>
        ) : (
          <label className="block text-xs font-semibold" style={muted}>Activity
            <input className={field + " mt-1"} style={fieldStyle} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Quick change under the stage" />
          </label>
        )}
        {fromLibrary && picked && !picked.ready && <p className="text-xs m-0" style={{ color: "#F2C46B" }}>That library RA isn&apos;t signed yet: the copy starts as it stands.</p>}
        <p className="text-xs m-0" style={muted}>It starts as a draft with the show&apos;s own ref. Change it for the show, then the pack goes for review.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>{busy ? "Adding…" : fromLibrary ? "Copy into the show" : "Add and write it"}</button>
        </div>
      </div>
    </Modal>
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
        <SignaturePad label="Director's signature" onChange={setSig} />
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
  const [countersign, setCountersign] = useState(false);
  const [busy, setBusy] = useState(false);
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
        <span className="text-xs font-bold px-2 py-1" style={st === "signed" ? good : st === "draft" ? draft : wait}>{PACK_STATUS_LABEL[st]}</span>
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
          <p className="text-xs m-0" style={muted}>{d.venues.length ? `venues with a plan · ${d.venues.filter(v => v.cpp?.status === "signed").length} signed` : "Add the venue or tour stops"}</p>
        </div>
        <div className="rounded-lg border p-3" style={card}>
          <p className="text-xs font-bold uppercase m-0" style={muted}>Read and signed</p>
          <p className="text-2xl font-bold text-white m-0">{d.counts.read} / {d.counts.readers}</p>
          <p className="text-xs m-0" style={muted}>across the pack&apos;s RAs</p>
        </div>
      </div>

      <div className="rounded-lg border p-4" style={card}>
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <h3 className="text-sm font-bold text-white m-0 mr-auto">Risk assessments by phase</h3>
          <button type="button" onClick={() => setAdding({ phase: "get_in", lib: true })} className="px-3 py-1 text-xs font-bold" style={outline}>+ Add from library</button>
          <button type="button" onClick={() => setAdding({ phase: "get_in", lib: false })} className="px-3 py-1 text-xs font-bold" style={outline}>+ Show-specific RA</button>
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
                  <span className="text-sm font-semibold text-white mr-auto">{ph.label}{ph.note && <span className="block text-xs font-normal" style={muted}>{ph.note}</span>}</span>
                  <span className="text-xs" style={muted}>{ph.ras.length} RA{ph.ras.length === 1 ? "" : "s"}{kinds ? ` · ${kinds.charAt(0).toUpperCase()}${kinds.slice(1)}` : ""}</span>
                  {s && <span className="text-xs font-bold px-2 py-0.5" style={statusStyle(s)}>{DISPLAY_LABEL[s]}</span>}
                  <span aria-hidden className="text-xs" style={muted}>{isOpen ? "▲" : "▼"}</span>
                </button>
                {isOpen && (
                  <div className="pb-3 pl-2 space-y-1.5">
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

      <div className="rounded-lg border p-4" style={card}>
        <div className="flex flex-wrap items-start gap-2 mb-2">
          <div className="mr-auto">
            <h3 className="text-sm font-bold text-white m-0">CDM Construction Phase Plans</h3>
            <p className="text-xs m-0 mt-0.5" style={muted}>One per venue, on PSG&apos;s CPP template. The producer is usually client, principal designer and principal contractor; PSG&apos;s production managers carry out functions of the client.</p>
          </div>
        </div>
        {d.venues.length === 0 ? <p className="text-sm m-0" style={muted}>No venue yet: set the production&apos;s venue, or add tour stops on the Tour tab.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase" style={muted}><th className="py-2 pr-3">Venue</th><th className="py-2 pr-3">Get-in</th><th className="py-2">CPP</th></tr></thead>
              <tbody>
                {d.venues.map(v => (
                  <tr key={v.tourStopId ?? "own"} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="py-2 pr-3 text-white">{v.venueName}</td>
                    <td className="py-2 pr-3" style={muted}>{v.getIn || "—"}</td>
                    <td className="py-2">{v.cpp
                      ? <Link href={`/health-safety/cpps/${v.cpp.id}`} className="text-xs font-bold px-2 py-0.5 no-underline" style={v.cpp.status === "signed" ? good : v.cpp.status === "draft" ? draft : wait}>v{v.cpp.version} · {v.cpp.status === "draft" ? "Draft" : v.cpp.status === "review" ? "With reviewer" : PACK_STATUS_LABEL[v.cpp.status]}</Link>
                      : <button type="button" onClick={() => startCpp(v.tourStopId)} disabled={busy} className="px-2 py-0.5 text-xs font-bold" style={outline}>{d.venues.some(x => x.cpp) ? "Copy a plan for this venue" : "Start the plan"}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {d.otherPlans.length > 0 && <p className="text-xs m-0 mt-2" style={muted}>Plans for venues no longer on the show: {d.otherPlans.map((o, i) => <span key={o.id}>{i ? ", " : ""}<Link href={`/health-safety/cpps/${o.id}`} className="text-blue-300 hover:underline">{o.venueName} v{o.version}</Link></span>)}</p>}
      </div>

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
          <Step n={4} title="Read and signed by the company and crew" who={`${d.counts.read} of ${d.counts.readers} signed (each RA's read list)`}
            state={p.counterAt ? { label: "Open", style: wait } : { label: "Not yet", style: draft }} />
        </ol>
        <p className="text-xs m-0 mt-3" style={muted}>Changing any of the pack&apos;s risk assessments or method statements takes the sign-off off: it&apos;s written, reviewed and countersigned again as it stands.</p>
      </div>

      {d.me.hsEditor && <p className="text-xs m-0 text-right"><button type="button" onClick={remove} className="text-red-300 hover:underline bg-transparent">Remove the H&amp;S pack</button></p>}

      {adding && <AddRa d={d} phase={adding.phase} fromLibrary={adding.lib} onClose={() => setAdding(null)} onDone={go} />}
      {newMs && <NewMs packId={p.id} onClose={() => setNewMs(false)} onDone={id => router.push(`/health-safety/method-statements/${id}`)} />}
      {sendBack && <SendBack packId={p.id} onClose={() => setSendBack(false)} onDone={() => { setSendBack(false); load(); }} />}
      {countersign && <Countersign d={d} onClose={() => setCountersign(false)} onDone={() => { setCountersign(false); load(); }} />}
    </section>
  );
}
