"use client";

// Group H&S stage 7 part 2 (12 Dec 2026): the parts of a show's H&S pack panel (board 10) that deal with
// the outside world: the venues on the tour (each venue's own RAMS asked for and kept, its Construction
// Phase Plan, and the pack sent before its get-in), an outside consultant's uploaded RAMS, the whole pack
// as one PDF, and step 4, the read list for the company and crew.
import { useRef, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { PACK_STATUS_LABEL, PHASES, RAMS_TYPES, VENUE_RAMS_LABEL, ramsFileProblem, sendWarnings } from "@/lib/hsShowCore";
import type { PackDetail } from "@/lib/hsShow";
import type { PackExport } from "@/lib/hsPackParts";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const good = { background: "#123B2C", color: "#7FE0A8" }, wait = { background: "#2A2410", color: "#F2C46B" }, draft = { background: "#1E2A55", color: "#C9D2F0" };
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const ACCEPT = Object.keys(RAMS_TYPES).join(",");
type Venue = PackDetail["venues"][number];
const venueKey = (v: { tourStopId: number | null }) => (v.tourStopId == null ? "own" : String(v.tourStopId));

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(j.error ?? "That didn't work"); return null; }
  return j;
}
async function upload(url: string, file: File, extra: Record<string, string> = {}) {
  const bad = ramsFileProblem(file);
  if (bad) { await alertDialog(bad); return false; }
  const fd = new FormData();
  fd.set("file", file);
  for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  const r = await fetch(url, { method: "POST", body: fd });
  if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "The upload didn't work"); return false; }
  return true;
}

/** The whole pack (or one venue's) as a PDF, made here in the browser. */
export async function packPdf(exportUrl: string, readList: boolean, venueName?: string, pick?: { phases: string[]; methodIds: number[]; cpps: boolean; cppIds?: number[]; label?: string }) {
  const r = await fetch(exportUrl);
  if (!r.ok) { await alertDialog("Couldn't get the pack. Try again."); return null; }
  const x = (await r.json()) as PackExport;
  const { buildPackPdf } = await import("@/lib/hsPackPdf");
  return { doc: await buildPackPdf(x, { readList, ...(pick ?? {}) }), name: `${x.pack.show} H&S pack${venueName ? ` ${venueName}` : ""}${pick?.label ? ` (${pick.label})` : ""}`.replace(/[\\/:*?"<>|]+/g, "-") };
}

/** Export: tick the phases (just the rehearsal RAs, say) and the other parts that go in. */
function ExportPick({ d, onClose }: { d: PackDetail; onClose: () => void }) {
  // Phases with RAs or method statements in them; method statements follow the phases ticked (11 Dec)
  const withRas = d.phases.filter(ph => ph.ras.length > 0 || d.methods.some(m => m.phases.includes(ph.key as never)));
  const [phases, setPhasesRaw] = useState<string[]>(withRas.map(ph => ph.key));
  const [methodIds, setMethodIds] = useState<number[]>(d.methods.map(m => m.id));
  const methods = methodIds.length > 0;
  function setPhases(next: (x: string[]) => string[]) {
    const now = next(phases);
    setPhasesRaw(now);
    setMethodIds(ids => d.methods.filter(m => (m.phases.length ? m.phases.some(k => now.includes(k)) : ids.includes(m.id))).map(m => m.id));
  }
  // One Construction Phase Plan per venue: tick the venues wanted (11 Dec)
  const plans = d.venues.flatMap(v => (v.cpp ? [{ id: v.cpp.id, venue: v.venueName, version: v.cpp.version }] : []));
  const [cppIds, setCppIds] = useState<number[]>(plans.map(c => c.id));
  const cpps = cppIds.length > 0, allCpps = cppIds.length === plans.length;
  const [readList, setReadList] = useState(true);
  const [busy, setBusy] = useState(false);
  const everything = phases.length === withRas.length && methodIds.length === d.methods.length && allCpps;
  async function go() {
    if (!phases.length && !methods && !cpps) return alertDialog("Tick something to export");
    setBusy(true);
    const venueLabel = !allCpps && cppIds.length ? plans.filter(c => cppIds.includes(c.id)).map(c => c.venue).join(", ") : "";
    const label = everything ? undefined : [phases.length ? withRas.filter(ph => phases.includes(ph.key)).map(ph => ph.label).join(", ") : "", venueLabel].filter(Boolean).join(", ") || "part";
    const p = await packPdf(`/api/hs/show-packs/${d.pack.id}/export?venue=all`, readList, undefined, { phases, methodIds, cpps, cppIds: allCpps ? undefined : cppIds, label });
    setBusy(false);
    if (p) { p.doc.save(`${p.name}.pdf`); onClose(); }
  }
  const box = (on: boolean, set: (v: boolean) => void, label: string, note?: string, key: string = label) => (
    <label key={key} className="flex items-start gap-2 text-sm text-white"><input type="checkbox" className="mt-1" checked={on} onChange={e => set(e.target.checked)} /><span>{label}{note && <span className="block text-xs" style={muted}>{note}</span>}</span></label>
  );
  return (
    <Modal title="Export the H&S pack" onClose={onClose}>
      <div className="space-y-3">
        <fieldset className="m-0 p-0 border-0 space-y-1.5">
          <legend className="text-xs font-semibold mb-1" style={muted}>Phases</legend>
          {withRas.length === 0 && <p className="text-sm m-0" style={muted}>No risk assessments or method statements yet.</p>}
          {withRas.map(ph => box(phases.includes(ph.key), v => setPhases(x => (v ? PHASES.map(p => p.key).filter(k => k === ph.key || x.includes(k)) : x.filter(k => k !== ph.key))), ph.label,
            `${ph.ras.length} RA${ph.ras.length === 1 ? "" : "s"}${(n => (n ? ` · ${n} method statement${n === 1 ? "" : "s"}` : ""))(d.methods.filter(m => m.phases.includes(ph.key as never)).length)}${ph.key === "rehearsals" && d.pack.rehearsalRoom ? ` · ${d.pack.rehearsalRoom}` : ""}`))}
        </fieldset>
        {d.methods.length > 0 && (
          <fieldset className="m-0 p-0 border-0 space-y-1.5">
            <legend className="text-xs font-semibold mb-1" style={muted}>Method statements <span className="font-normal">(follow the phases ticked)</span></legend>
            {d.methods.map(m => box(methodIds.includes(m.id), v => setMethodIds(x => (v ? d.methods.map(y => y.id).filter(id => id === m.id || x.includes(id)) : x.filter(id => id !== m.id))), `MS ${m.number}: ${m.title}`,
              m.phases.length ? PHASES.filter(p => m.phases.includes(p.key)).map(p => p.label).join(", ") : "No phase: not linked to any RAs"))}
          </fieldset>
        )}
        {plans.length > 0 && (
          <fieldset className="m-0 p-0 border-0 space-y-1.5">
            <legend className="text-xs font-semibold mb-1" style={muted}>Construction Phase Plans, by venue</legend>
            {plans.map(c => box(cppIds.includes(c.id), v => setCppIds(x => (v ? plans.map(y => y.id).filter(id => id === c.id || x.includes(id)) : x.filter(id => id !== c.id))), c.venue, `Version ${c.version}`, `cpp-${c.id}`))}
          </fieldset>
        )}
        <fieldset className="m-0 p-0 border-0 space-y-1.5">
          <legend className="text-xs font-semibold mb-1" style={muted}>Also in the pack</legend>
          {box(readList, setReadList, "Read and signed list")}
        </fieldset>
        <p className="text-xs m-0" style={muted}>The cover, sign-off and contents always go in.{everything ? "" : " The cover says which part it is."}</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Making…" : everything ? "Export whole pack" : "Export"}</button>
        </div>
      </div>
    </Modal>
  );
}

function myName(d: PackDetail) { return d.staff.find(s => s.id === d.me.id)?.name ?? "[Your name]"; }

function AskVenue({ d, v, onClose, onDone }: { d: PackDetail; v: Venue; onClose: () => void; onDone: () => void }) {
  const show = d.pack.production.name;
  const [to, setTo] = useState(v.email ?? "");
  const [message, setMessage] = useState(`Hello,\n\nWe're bringing ${show} to ${v.venueName}${v.getIn ? `, with the get-in on ${v.getIn}` : ""}. Please could you send us the venue's own risk assessments and method statements (RAMS), and let us know anything we should plan for at the get-in?\n\nThank you,\n${myName(d)}\nProduction Solutions Group`);
  const [busy, setBusy] = useState(false);
  async function go(action: "ask" | "asked_by_hand") {
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${d.pack.id}/venues`, "POST", { tourStopId: v.tourStopId, action, to, message });
    setBusy(false);
    if (j) onDone();
  }
  return (
    <Modal title={`Ask ${v.venueName} for their RAMS`} onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-xs font-semibold" style={muted}>To
          <input className={field + " mt-1"} style={fieldStyle} type="email" value={to} onChange={e => setTo(e.target.value)} placeholder="The venue's technical or production contact" />
        </label>
        {!v.email && <p className="text-xs m-0" style={{ color: "#F2C46B" }}>The venue has no email address in the Venues directory: type one in, or add it to the venue.</p>}
        <label className="block text-xs font-semibold" style={muted}>Message
          <textarea className={field + " mt-1"} style={fieldStyle} rows={9} value={message} onChange={e => setMessage(e.target.value)} />
        </label>
        <p className="text-xs m-0" style={muted}>Replies come to you. When their RAMS arrive, upload them here against the venue.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => go("asked_by_hand")} disabled={busy} className="px-3 py-1.5 text-sm font-semibold mr-auto" style={outline}>I asked them another way</button>
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={() => go("ask")} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>{busy ? "Sending…" : "Send"}</button>
        </div>
      </div>
    </Modal>
  );
}

function SendToVenue({ d, first, onClose, onDone }: { d: PackDetail; first: Venue; onClose: () => void; onDone: () => void }) {
  const show = d.pack.production.name;
  const [key, setKey] = useState(venueKey(first));
  const v = d.venues.find(x => venueKey(x) === key) ?? first;
  const text = (x: Venue) => `Hello,\n\nPlease find attached the H&S pack for ${show} at ${x.venueName}${x.getIn ? ` (get-in ${x.getIn})` : ""}: our risk assessments, method statements and the Construction Phase Plan for your venue.\n\nIf anything at the venue changes what's in it, please let us know before the get-in.\n\nThank you,\n${myName(d)}\nProduction Solutions Group`;
  const [to, setTo] = useState(first.email ?? "");
  const [message, setMessage] = useState(text(first));
  const [busy, setBusy] = useState<string | null>(null);
  const warnings = sendWarnings(v.cpp);
  function pick(k: string) {
    const n = d.venues.find(x => venueKey(x) === k);
    setKey(k);
    if (n) { setTo(n.email ?? ""); setMessage(text(n)); }
  }
  async function make() { return packPdf(`/api/hs/show-packs/${d.pack.id}/export?venue=${venueKey(v)}`, false, v.venueName); }
  async function download() {
    setBusy("download");
    const p = await make();
    setBusy(null);
    p?.doc.save(`${p.name}.pdf`);
  }
  async function go() {
    setBusy("send");
    const p = await make();
    if (!p) { setBusy(null); return; }
    const j = await send(`/api/hs/show-packs/${d.pack.id}/send`, "POST", { tourStopId: v.tourStopId, to, message, pdf: p.doc.output("datauristring") });
    setBusy(null);
    if (j) onDone();
  }
  async function byHand() {
    if (!await confirmDialog(`Record that the pack went to ${v.venueName} outside the Hub?`)) return;
    setBusy("hand");
    const j = await send(`/api/hs/show-packs/${d.pack.id}/venues`, "POST", { tourStopId: v.tourStopId, action: "sent_by_hand" });
    setBusy(null);
    if (j) onDone();
  }
  return (
    <Modal title="Send the pack to a venue" onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-xs font-semibold" style={muted}>Venue
          <select className={field + " mt-1"} style={fieldStyle} value={key} onChange={e => pick(e.target.value)}>
            {d.venues.map(x => <option key={venueKey(x)} value={venueKey(x)}>{x.venueName}{x.getIn ? ` · get-in ${x.getIn}` : ""}{x.sent === "sent" ? " · sent" : x.sent === "resend" ? " · send again" : ""}</option>)}
          </select>
        </label>
        <p className="text-xs m-0" style={muted}>The PDF holds the pack&apos;s risk assessments, method statements and {v.venueName}&apos;s Construction Phase Plan{d.pack.consultant && d.files.length ? `, with the consultant's ${d.files.length} file${d.files.length === 1 ? "" : "s"} attached` : ""}.</p>
        {warnings.map(w => <p key={w} className="text-xs m-0" style={{ color: "#F2C46B" }}>{w}.</p>)}
        <label className="block text-xs font-semibold" style={muted}>To
          <input className={field + " mt-1"} style={fieldStyle} type="email" value={to} onChange={e => setTo(e.target.value)} placeholder="The venue's technical or production contact" />
        </label>
        <label className="block text-xs font-semibold" style={muted}>Message
          <textarea className={field + " mt-1"} style={fieldStyle} rows={9} value={message} onChange={e => setMessage(e.target.value)} />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={download} disabled={!!busy} className="px-3 py-1.5 text-sm font-semibold" style={outline}>{busy === "download" ? "Making…" : "Download it"}</button>
          <button type="button" onClick={byHand} disabled={!!busy} className="px-3 py-1.5 text-sm font-semibold mr-auto" style={outline}>Sent it myself</button>
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={!!busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>{busy === "send" ? "Sending…" : "Send"}</button>
        </div>
      </div>
    </Modal>
  );
}

/** The buttons at the top of the pack: the whole pack as one PDF, and send it to a venue. */
export function PackActions({ d, onChanged }: { d: PackDetail; onChanged: () => void }) {
  const [sending, setSending] = useState(false);
  const signed = d.pack.status === "signed";
  const [picking, setPicking] = useState(false);
  async function openSend() {
    if (!signed) return alertDialog("The pack goes to venues once a director has countersigned it.");
    if (!d.venues.length) return alertDialog("Add the production's venue, or its tour stops, first.");
    setSending(true);
  }
  const first = d.venues.find(v => v.sent !== "sent") ?? d.venues[0];
  return (
    <>
      <button type="button" onClick={() => setPicking(true)} className="px-3 py-1 text-xs font-bold" style={outline}>Export pack</button>
      {picking && <ExportPick d={d} onClose={() => setPicking(false)} />}
      <button type="button" onClick={openSend} className="px-3 py-1 text-xs font-bold disabled:opacity-50" style={signed ? primary : outline} title={signed ? "" : "Once a director has countersigned it"}>Send to venue</button>
      {sending && first && <SendToVenue d={d} first={first} onClose={() => setSending(false)} onDone={() => { setSending(false); onChanged(); }} />}
    </>
  );
}

/** Venues on the tour: get-in, the venue's own RAMS, its Construction Phase Plan, and whether the pack has gone to it. */
export function VenuesCard({ d, busy, startCpp, onChanged }: { d: PackDetail; busy: boolean; startCpp: (tourStopId: number | null) => void; onChanged: () => void }) {
  const [asking, setAsking] = useState<Venue | null>(null);
  const [sendingTo, setSendingTo] = useState<Venue | null>(null);
  const fileFor = useRef<Venue | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const base = `/api/hs/show-packs/${d.pack.id}`;
  async function picked(f: File | undefined) {
    const v = fileFor.current;
    if (!f || !v) return;
    if (await upload(`${base}/venues/rams`, f, { tourStopId: venueKey(v) })) onChanged();
  }
  async function removeRams(v: Venue) {
    if (!await confirmDialog(`Take ${v.venueName}'s RAMS off the pack?`)) return;
    if (await send(`${base}/venues/rams?tourStopId=${venueKey(v)}`, "DELETE")) onChanged();
  }
  const signed = d.pack.status === "signed";
  return (
    <div className="rounded-lg border p-4" style={card}>
      <div className="mb-2">
        <h3 className="text-sm font-bold text-white m-0">{d.venues.length > 1 ? "Venues on this tour" : "Venue"}</h3>
        <p className="text-xs m-0 mt-0.5" style={muted}>Each venue&apos;s own RAMS asked for and kept here; one CDM Construction Phase Plan per venue on PSG&apos;s CPP template (the producer is usually client, principal designer and principal contractor; PSG&apos;s production managers carry out functions of the client); and the pack sent to each venue before its get-in.</p>
      </div>
      <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={e => { picked(e.target.files?.[0]); e.target.value = ""; }} />
      {d.venues.length === 0 ? <p className="text-sm m-0" style={muted}>No venue yet: set the production&apos;s venue, or add tour stops on the Tour tab.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase" style={muted}><th className="py-2 pr-3">Venue</th><th className="py-2 pr-3">Get-in</th><th className="py-2 pr-3">Venue RAMS</th><th className="py-2 pr-3">CPP</th><th className="py-2">Pack sent</th></tr></thead>
            <tbody>
              {d.venues.map(v => (
                <tr key={venueKey(v)} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="py-2 pr-3 text-white">{v.venueName}</td>
                  <td className="py-2 pr-3" style={muted}>{v.getIn || "—"}</td>
                  <td className="py-2 pr-3">
                    <span className="text-xs font-bold px-2 py-0.5" style={v.rams === "received" ? good : v.rams === "asked" ? wait : draft}>{VENUE_RAMS_LABEL[v.rams]}{v.rams === "received" ? ` ${day(v.receivedAt)}` : v.rams === "asked" ? ` ${day(v.askedAt)}` : ""}</span>
                    <div className="flex flex-wrap gap-x-2 mt-1 text-xs">
                      {v.fileName && <a href={`${base}/venues/rams?tourStopId=${venueKey(v)}`} target="_blank" rel="noreferrer" className="text-blue-300 hover:underline">Open</a>}
                      {v.rams !== "received" && <button type="button" onClick={() => setAsking(v)} className="text-blue-300 hover:underline bg-transparent">{v.rams === "asked" ? "Ask again" : "Ask"}</button>}
                      <button type="button" onClick={() => { fileFor.current = v; input.current?.click(); }} className="text-blue-300 hover:underline bg-transparent">{v.fileName ? "Replace" : "Upload"}</button>
                      {v.fileName && <button type="button" onClick={() => removeRams(v)} className="text-red-300 hover:underline bg-transparent">Remove</button>}
                    </div>
                  </td>
                  <td className="py-2 pr-3">{v.cpp
                    ? <Link href={`/health-safety/cpps/${v.cpp.id}`} className="text-xs font-bold px-2 py-0.5 no-underline" style={v.cpp.status === "signed" ? good : v.cpp.status === "draft" ? draft : wait}>v{v.cpp.version} · {v.cpp.status === "draft" ? "Draft" : v.cpp.status === "review" ? "With reviewer" : PACK_STATUS_LABEL[v.cpp.status]}</Link>
                    : <button type="button" onClick={() => startCpp(v.tourStopId)} disabled={busy} className="px-2 py-0.5 text-xs font-bold" style={outline}>{d.venues.some(x => x.cpp) ? "Copy a plan for this venue" : "Start the plan"}</button>}</td>
                  <td className="py-2">
                    {v.sent === "not_sent" ? <span className="text-xs" style={muted}>Not yet</span>
                      : <span className="text-xs font-bold px-2 py-0.5" style={v.sent === "sent" ? good : wait}>{v.sent === "sent" ? `Sent ${day(v.sentAt)}` : "Changed since: send again"}</span>}
                    {v.sentAt && <span className="block text-xs mt-0.5" style={muted}>{v.sentTo ? `to ${v.sentTo}` : "by hand"}{v.sentName ? ` · ${v.sentName}` : ""}</span>}
                    {signed && v.sent !== "sent" && <button type="button" onClick={() => setSendingTo(v)} className="block text-xs text-blue-300 hover:underline bg-transparent mt-1">Send</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d.otherPlans.length > 0 && <p className="text-xs m-0 mt-2" style={muted}>Plans for venues no longer on the show: {d.otherPlans.map((o, i) => <span key={o.id}>{i ? ", " : ""}<Link href={`/health-safety/cpps/${o.id}`} className="text-blue-300 hover:underline">{o.venueName} v{o.version}</Link></span>)}</p>}
      {asking && <AskVenue d={d} v={asking} onClose={() => setAsking(null)} onDone={() => { setAsking(null); onChanged(); }} />}
      {sendingTo && <SendToVenue d={d} first={sendingTo} onClose={() => setSendingTo(null)} onDone={() => { setSendingTo(null); onChanged(); }} />}
    </div>
  );
}

/** An outside consultant's RAMS, uploaded instead of writing the pack in the Hub. */
export function ConsultantFiles({ d, onChanged }: { d: PackDetail; onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/hs/show-packs/${d.pack.id}/files`;
  async function picked(f: File | undefined) {
    if (!f) return;
    if (d.pack.writtenAt && !await confirmDialog("Adding a file takes the pack's sign-off off: it's written, reviewed and countersigned again. Go on?")) return;
    setBusy(true);
    const ok = await upload(base, f);
    setBusy(false);
    if (ok) onChanged();
  }
  async function remove(id: number, name: string) {
    if (!await confirmDialog(`Remove ${name}?${d.pack.writtenAt ? " The pack's sign-off comes off too." : ""}`)) return;
    if (await send(`${base}?fileId=${id}`, "DELETE")) onChanged();
  }
  return (
    <div className="rounded-lg border p-4" style={card}>
      <div className="flex flex-wrap items-start gap-2 mb-2">
        <div className="mr-auto">
          <h3 className="text-sm font-bold text-white m-0">{d.pack.consultant}&apos;s RAMS</h3>
          <p className="text-xs m-0 mt-0.5" style={muted}>The outside consultant&apos;s risk assessments and method statements, uploaded here. They&apos;re reviewed, countersigned, sent to venues and read the same way as a pack written in the Hub.</p>
        </div>
        <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={e => { picked(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="px-3 py-1 text-xs font-bold" style={outline}>{busy ? "Uploading…" : "+ Upload RAMS"}</button>
      </div>
      {d.files.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing uploaded yet: PDF, Word or a photo, up to 15 MB each.</p> : (
        <ul className="list-none m-0 p-0">
          {d.files.map(f => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 py-1.5 border-t first:border-t-0 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
              <a href={`${base}?fileId=${f.id}`} target="_blank" rel="noreferrer" className="text-white hover:underline mr-auto">{f.name}</a>
              <span className="text-xs" style={muted}>{Math.max(1, Math.round(f.size / 1024))} KB · {f.uploadedName ?? "—"} · {day(f.createdAt)}</span>
              <button type="button" onClick={() => remove(f.id, f.name)} className="text-xs text-red-300 hover:underline bg-transparent">Remove</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Step 4: who has read and signed the pack. */
export function ReadList({ d, onChanged }: { d: PackDetail; onChanged: () => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/api/hs/show-packs/${d.pack.id}/readers`;
  const ready = !!d.pack.counterAt;
  async function act(body: unknown) {
    setBusy(true);
    const j = await send(base, "POST", body);
    setBusy(false);
    if (j) onChanged();
    return j;
  }
  async function sync() {
    const j = await act({ action: "sync" });
    if (j) await alertDialog(j.added ? `${j.added} added from the crew booked and the show's team.` : "Everyone booked is on the list already.");
  }
  async function add() {
    if (!name.trim()) return alertDialog("Give their name");
    if (await act({ action: "add", name, role })) { setName(""); setRole(""); }
  }
  async function remove(id: number, who: string) {
    if (await confirmDialog(`Take ${who} off the read list?`)) await act({ action: "remove", readerId: id });
  }
  return (
    <div className="mt-2 ml-9 rounded border p-3" style={{ borderColor: "var(--psg-card-border)" }}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <p className="text-xs m-0 mr-auto" style={muted}>{ready ? "Everyone with a login is asked to read and sign it in My H&S or the crew app. Tick anyone who signed a paper copy." : "The list opens once a director has countersigned the pack; you can build it now."}</p>
        <button type="button" onClick={sync} disabled={busy} className="px-2 py-0.5 text-xs font-bold" style={outline}>Bring in the crew and team</button>
      </div>
      {d.readers.length === 0 ? <p className="text-sm m-0" style={muted}>No one on the list yet.</p> : (
        <table className="w-full text-sm">
          <tbody>
            {d.readers.map(r => (
              <tr key={r.id} className="border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
                <td className="py-1.5 pr-3 text-white">{r.name}{!r.userId && <span className="text-xs" style={muted}> · no login</span>}</td>
                <td className="py-1.5 pr-3" style={muted}>{r.role ?? ""}</td>
                <td className="py-1.5 pr-3">{r.signedAt ? <span className="text-xs font-bold px-2 py-0.5" style={good}>Signed {day(r.signedAt)}{r.via === "paper" ? " (paper)" : ""}</span> : <span className="text-xs" style={muted}>Not yet</span>}</td>
                <td className="py-1.5 text-right whitespace-nowrap">
                  {ready && !r.signedAt && <button type="button" onClick={() => act({ action: "paper", readerId: r.id })} disabled={busy} className="text-xs text-blue-300 hover:underline bg-transparent mr-3">Signed on paper</button>}
                  <button type="button" onClick={() => remove(r.id, r.name)} aria-label={`Remove ${r.name}`} className="text-xs text-red-300 hover:underline bg-transparent">Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="flex flex-wrap items-end gap-2 mt-2">
        <label className="text-xs font-semibold flex-1 min-w-[140px]" style={muted}>Add someone by name
          <input className={field + " mt-1"} style={fieldStyle} value={name} onChange={e => setName(e.target.value)} placeholder="[Name]" />
        </label>
        <label className="text-xs font-semibold flex-1 min-w-[120px]" style={muted}>Role
          <input className={field + " mt-1"} style={fieldStyle} value={role} onChange={e => setRole(e.target.value)} placeholder="e.g. Company, Swing" />
        </label>
        <button type="button" onClick={add} disabled={busy} className="px-3 py-1.5 text-xs font-bold" style={outline}>Add</button>
      </div>
    </div>
  );
}
