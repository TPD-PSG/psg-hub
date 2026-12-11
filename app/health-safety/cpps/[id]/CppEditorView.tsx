"use client";

// Group H&S stage 7 (11 Dec 2026): the Construction Phase Plan editor (board 11). One plan per venue on
// PSG's CPP template: 1 the plan, 2 working together, 3 risk management (ticked from the library),
// 4 sign-off. Copy to the next venue, preview the PDF (board 13), send it for review.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import SignaturePad from "@/components/SignaturePad";
import { F10_RULE, KEY_RISKS, RISK_LIBRARY, cppProblems, type CppData, type RiskItem, type TeamRow, type WorkRow } from "@/lib/hsCppCore";
import { PACK_STATUS_LABEL } from "@/lib/hsShowCore";
import type { CppDetail } from "@/lib/hsCpp";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const day = (s: string | Date | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const good = { background: "#123B2C", color: "#7FE0A8" }, wait = { background: "#2A2410", color: "#F2C46B" }, draft = { background: "#1E2A55", color: "#C9D2F0" };
const PARTS = ["Plan", "Working together", "Risk management", "Sign-off"] as const;

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(j.error ?? "That didn't work"); return null; }
  return j;
}

function Text({ label, value, onChange, rows, placeholder }: { label: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) {
  return (
    <label className="block text-xs font-semibold" style={muted}>{label}
      {rows ? <textarea className={field + " mt-1"} style={fieldStyle} rows={rows} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} />
        : <input className={field + " mt-1"} style={fieldStyle} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} />}
    </label>
  );
}

type SetPart = (p: Partial<CppData>) => void;

function PartPlan({ d, set }: { d: CppData; set: SetPart }) {
  const setWork = (i: number, w: WorkRow) => set({ work: d.work.map((x, j) => (j === i ? w : x)) });
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Text label="Job name" value={d.jobName} onChange={v => set({ jobName: v })} />
        <Text label="Client" value={d.client} onChange={v => set({ client: v })} placeholder="[Producer Ltd]" />
        <Text label="Get-in and fit-up" value={d.getIn} onChange={v => set({ getIn: v })} />
        <Text label="Get-out" value={d.getOut} onChange={v => set({ getOut: v })} />
        <Text label="Location" value={d.location} onChange={v => set({ location: v })} />
        <Text label="Client primary contact" value={d.clientContact} onChange={v => set({ clientContact: v })} placeholder="[Name], [role], [address, phone]" />
        <Text label="Principal designer" value={d.principalDesigner} onChange={v => set({ principalDesigner: v })} />
        <Text label="Principal contractor" value={d.principalContractor} onChange={v => set({ principalContractor: v })} />
        <Text label="Production managers" value={d.productionManagers} onChange={v => set({ productionManagers: v })} placeholder="[Names], Production Solutions Group (functions of client)" />
        <Text label="H&S consultant" value={d.consultant} onChange={v => set({ consultant: v })} />
        <div className="sm:col-span-2"><Text label="Compiled by" value={d.compiledBy} onChange={v => set({ compiledBy: v })} placeholder="[Production manager], PSG; reviewed by [Competent person]" /></div>
      </div>
      <div>
        <p className="text-xs font-semibold m-0" style={muted}>What is the job?</p>
        {d.work.map((w, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[180px_1fr_auto] mt-2">
            <input aria-label={`Work ${i + 1}`} className={field} style={fieldStyle} value={w.work} onChange={e => setWork(i, { ...w, work: e.target.value })} />
            <input aria-label={`Work ${i + 1}: what it covers`} className={field} style={fieldStyle} value={w.covers} onChange={e => setWork(i, { ...w, covers: e.target.value })} />
            <button type="button" aria-label="Remove" onClick={() => set({ work: d.work.filter((_, j) => j !== i) })} className="px-2 text-red-300">✕</button>
          </div>
        ))}
        <button type="button" onClick={() => set({ work: [...d.work, { work: "", covers: "" }] })} className="mt-2 px-3 py-1 text-xs font-bold" style={outline}>+ Work</button>
      </div>
      <Text label="Construction schedule" value={d.schedule} onChange={v => set({ schedule: v })} />
      <Text label="Anything the venue has told us" value={d.venueNotes} onChange={v => set({ venueNotes: v })} rows={2} placeholder="No" />
    </div>
  );
}

function PartTogether({ d, set }: { d: CppData; set: SetPart }) {
  const setTeam = (i: number, t: TeamRow) => set({ team: d.team.map((x, j) => (j === i ? t : x)) });
  const toggle = (r: string) => set({ keyRisks: d.keyRisks.includes(r) ? d.keyRisks.filter(x => x !== r) : [...d.keyRisks, r] });
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold m-0" style={muted}>Who is working on the job</p>
        <div className="grid gap-2 mt-2">
          {d.team.map((t, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[180px_1fr_200px_auto]">
              <input aria-label={`Role ${i + 1}`} className={field} style={fieldStyle} value={t.role} onChange={e => setTeam(i, { ...t, role: e.target.value })} />
              <input aria-label={`${t.role || `Role ${i + 1}`}: who`} className={field} style={fieldStyle} value={t.who} onChange={e => setTeam(i, { ...t, who: e.target.value })} placeholder="[Name]" />
              <input aria-label={`${t.role || `Role ${i + 1}`}: CDM role`} className={field} style={fieldStyle} value={t.cdm} onChange={e => setTeam(i, { ...t, cdm: e.target.value })} placeholder="CDM role" />
              <button type="button" aria-label="Remove" onClick={() => set({ team: d.team.filter((_, j) => j !== i) })} className="px-2 text-red-300">✕</button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => set({ team: [...d.team, { role: "", who: "", cdm: "" }] })} className="mt-2 px-3 py-1 text-xs font-bold" style={outline}>+ Person</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Text label="Other workers / trades taking part" value={d.otherTrades} onChange={v => set({ otherTrades: v })} rows={2} placeholder="Venue technical staff, casual crew…" />
        <Text label="Trades involved" value={d.trades} onChange={v => set({ trades: v })} rows={2} placeholder="Rigging, carpentry, electrics…" />
        <Text label="Who is responsible for the work being managed safely" value={d.responsibility} onChange={v => set({ responsibility: v })} rows={3} />
        <Text label="Welfare (toilets, washing with hot and cold water, rest)" value={d.welfare} onChange={v => set({ welfare: v })} rows={3} placeholder="e.g. Agreement obtained to use venue welfare and first aid facilities" />
      </div>
      <fieldset className="m-0 p-0 border-0">
        <legend className="text-xs font-semibold" style={muted}>Key safety risks on this job</legend>
        <div className="flex flex-wrap gap-2 mt-2">
          {KEY_RISKS.map(r => (
            <label key={r} className="flex items-center gap-1.5 text-xs px-2 py-1 cursor-pointer" style={d.keyRisks.includes(r) ? primary : { border: "1px solid #22307A", color: "var(--psg-muted)" }}>
              <input type="checkbox" className="sr-only" checked={d.keyRisks.includes(r)} onChange={() => toggle(r)} />{r}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <p className="text-xs font-semibold m-0" style={muted}>Construction zone rules</p>
        {d.zoneRules.map((z, i) => (
          <div key={i} className="flex gap-2 mt-2">
            <input aria-label={`Rule ${i + 1}`} className={field} style={fieldStyle} value={z} onChange={e => set({ zoneRules: d.zoneRules.map((x, j) => (j === i ? e.target.value : x)) })} />
            <button type="button" aria-label="Remove" onClick={() => set({ zoneRules: d.zoneRules.filter((_, j) => j !== i) })} className="px-2 text-red-300">✕</button>
          </div>
        ))}
        <button type="button" onClick={() => set({ zoneRules: [...d.zoneRules, ""] })} className="mt-2 px-3 py-1 text-xs font-bold" style={outline}>+ Rule</button>
      </div>
      <fieldset className="m-0 p-0 border-0">
        <legend className="text-xs font-semibold" style={muted}>Does this job need to be notified to HSE on Form F10?</legend>
        <p className="text-xs m-0 mt-1" style={muted}>{F10_RULE}</p>
        <div className="flex gap-4 mt-1 text-sm text-white">
          <label className="flex items-center gap-1.5"><input type="radio" name="f10" checked={d.f10 === "no"} onChange={() => set({ f10: "no" })} /> No</label>
          <label className="flex items-center gap-1.5"><input type="radio" name="f10" checked={d.f10 === "yes"} onChange={() => set({ f10: "yes" })} /> Yes</label>
        </div>
      </fieldset>
    </div>
  );
}

function RiskEditor({ r, onChange, onRemove }: { r: RiskItem; onChange: (r: RiskItem) => void; onRemove: () => void }) {
  return (
    <div className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
      <div className="grid gap-2 sm:grid-cols-[110px_160px_1fr_auto]">
        <select aria-label="Health or safety" className={field} style={fieldStyle} value={r.kind} onChange={e => onChange({ ...r, kind: e.target.value === "health" ? "health" : "safety" })}><option value="health">Health</option><option value="safety">Safety</option></select>
        <input aria-label="Trade" className={field} style={fieldStyle} value={r.trade} onChange={e => onChange({ ...r, trade: e.target.value })} placeholder="Trade, e.g. Carpentry" />
        <input aria-label="Activity" className={field} style={fieldStyle} value={r.activity} onChange={e => onChange({ ...r, activity: e.target.value })} placeholder="Activity" />
        <button type="button" aria-label="Remove" onClick={onRemove} className="px-2 text-red-300">✕</button>
      </div>
      <input aria-label="Risk" className={field} style={fieldStyle} value={r.risk} onChange={e => onChange({ ...r, risk: e.target.value })} placeholder="Risk" />
      <textarea aria-label="You will need to (one a line)" className={field} style={fieldStyle} rows={Math.max(2, r.needTo.length)} value={r.needTo.join("\n")} onChange={e => onChange({ ...r, needTo: e.target.value.split("\n") })} placeholder="You will need to… (one a line)" />
    </div>
  );
}

function PartRisks({ d, set }: { d: CppData; set: SetPart }) {
  const on = (k: string) => d.risks.some(r => r.key === k);
  const toggle = (item: RiskItem) => set({ risks: on(item.key) ? d.risks.filter(r => r.key !== item.key) : [...d.risks, { ...item, needTo: [...item.needTo] }] });
  return (
    <div className="space-y-4">
      <p className="text-sm m-0" style={muted}>Health risks and safety risks by trade, each as activity, risk and what you need to do. Tick the ones from the library that apply to this show, change them for it, and add your own.</p>
      <fieldset className="m-0 p-0 border-0">
        <legend className="text-xs font-semibold" style={muted}>Library</legend>
        <div className="grid gap-1 mt-1">
          {RISK_LIBRARY.map(item => (
            <label key={item.key} className="flex items-start gap-2 text-sm text-white"><input type="checkbox" className="mt-1" checked={on(item.key)} onChange={() => toggle(item)} /> <span><span className="text-xs font-bold uppercase mr-1" style={muted}>{item.trade}</span>{item.activity}</span></label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-2">
        {d.risks.map((r, i) => <RiskEditor key={r.key} r={r} onChange={x => set({ risks: d.risks.map((y, j) => (j === i ? x : y)) })} onRemove={() => set({ risks: d.risks.filter((_, j) => j !== i) })} />)}
      </div>
      <button type="button" onClick={() => set({ risks: [...d.risks, { key: `own-${Date.now()}`, kind: "safety", trade: "", activity: "New activity", risk: "", needTo: [] }] })} className="px-3 py-1 text-xs font-bold" style={outline}>+ Add a risk for this show</button>
    </div>
  );
}

function PartSignoff({ data, rep, setRep, saved, onDone }: { data: CppDetail; rep: { name: string; contact: string }; setRep: (r: { name: string; contact: string }) => void; saved: boolean; onDone: () => void }) {
  const c = data.cpp;
  const [busy, setBusy] = useState(false);
  const [signing, setSigning] = useState<"client" | "countersign" | null>(null);
  const [sig, setSig] = useState<string | null>(null);
  const [back, setBack] = useState(false);
  const [note, setNote] = useState("");
  async function step(body: Record<string, unknown>) {
    setBusy(true);
    const j = await send(`/api/hs/cpps/${c.id}/sign`, "POST", body);
    setBusy(false);
    if (j) { setSigning(null); setBack(false); onDone(); }
  }
  const rows = [
    { n: 1, title: "Client representative", who: c.clientAt ? `${c.clientRepName ?? "—"} · signed in the Hub by ${c.clientName ?? "—"} · ${day(c.clientAt)}` : data.problems.length ? `To finish: ${data.problems[0]}` : "Ready to sign for the client", state: c.clientAt ? { label: "Done", style: good } : { label: "Open", style: draft },
      action: !c.clientAt && <button type="button" disabled={!saved || data.problems.length > 0} onClick={() => setSigning("client")} className="px-3 py-1 text-xs font-bold disabled:opacity-50" style={primary}>Sign for the client</button> },
    { n: 2, title: "Reviewed by PSG's competent person", who: c.reviewedAt ? `${c.reviewedName ?? "—"} · ${day(c.reviewedAt)}` : `${data.pack.competentName ?? "[Competent person]"} · ${data.pack.competentQual ?? "qualification to add on the pack"}`, state: c.reviewedAt ? { label: "Done", style: good } : c.clientAt ? { label: "Waiting", style: wait } : { label: "Not yet", style: draft },
      action: c.clientAt && !c.reviewedAt && data.me.review && <><button type="button" onClick={() => setBack(true)} className="px-3 py-1 text-xs font-bold" style={outline}>Send back</button><button type="button" disabled={busy} onClick={() => step({ step: "reviewed" })} className="px-3 py-1 text-xs font-bold" style={primary}>Mark reviewed</button></> },
    { n: 3, title: "Countersigned by a director", who: c.counterAt ? `${c.counterName ?? "—"} · ${day(c.counterAt)}` : "A director (an admin)", state: c.counterAt ? { label: "Done", style: good } : c.reviewedAt ? { label: "Waiting", style: wait } : { label: "Not yet", style: draft },
      action: c.reviewedAt && !c.counterAt && data.me.admin && <button type="button" onClick={() => setSigning("countersign")} className="px-3 py-1 text-xs font-bold" style={primary}>Countersign</button> },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Text label="Client representative (name, role)" value={rep.name} onChange={v => setRep({ ...rep, name: v })} placeholder="[Production manager], for the client" />
        <Text label="Their email and phone" value={rep.contact} onChange={v => setRep({ ...rep, contact: v })} placeholder="[email] · [phone]" />
      </div>
      {c.reviewNote && !c.clientAt && <p className="text-sm m-0 px-3 py-2 rounded" style={{ background: "#3A1820", color: "#FFB4A8" }}>Sent back to check: {c.reviewNote}</p>}
      {!saved && <p className="text-xs m-0" style={{ color: "#F2C46B" }}>Save your changes first.</p>}
      <ol className="list-none m-0 p-0">
        {rows.map(r => (
          <li key={r.n} className="flex flex-wrap items-start gap-3 py-2.5 border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
            <span className="w-6 h-6 shrink-0 rounded-full grid place-items-center text-xs font-bold" style={primary}>{r.n}</span>
            <div className="mr-auto min-w-[160px]"><p className="m-0 text-sm font-semibold text-white">{r.title}</p><p className="m-0 text-xs mt-0.5" style={muted}>{r.who}</p></div>
            <div className="flex flex-wrap items-center gap-2">{r.action}<span className="text-xs font-bold px-2 py-0.5" style={r.state.style}>{r.state.label}</span></div>
          </li>
        ))}
      </ol>
      {signing && (
        <Modal title={signing === "client" ? "Sign for the client" : "Countersign the plan"} onClose={() => setSigning(null)}>
          <div className="space-y-3">
            {signing === "client" && <p className="text-sm m-0" style={muted}>Signing as {rep.name || "the client representative"}. PSG&apos;s production managers carry out functions of the client.</p>}
            <SignaturePad label={signing === "client" ? "Signature for the client" : "Director's signature"} onChange={setSig} mine={signing !== "client"} />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setSigning(null)} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button><button type="button" disabled={busy || !sig} onClick={() => step({ step: signing, signature: sig })} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>Sign</button></div>
          </div>
        </Modal>
      )}
      {back && (
        <Modal title="Send it back to check" onClose={() => setBack(false)}>
          <div className="space-y-3">
            <Text label="What needs checking" value={note} onChange={setNote} rows={4} />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setBack(false)} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button><button type="button" disabled={busy} onClick={() => step({ step: "send_back", note })} className="px-3 py-1.5 text-sm font-bold" style={primary}>Send back</button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function AddVenue({ data, copy, onClose }: { data: CppDetail; copy: boolean; onClose: () => void }) {
  const router = useRouter();
  const [stop, setStop] = useState(data.venuesLeft[0] ? String(data.venuesLeft[0].tourStopId ?? "") : "");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    const j = await send(`/api/hs/show-packs/${data.pack.id}/cpps`, "POST", { tourStopId: stop === "" ? null : Number(stop), copyFromId: copy ? data.cpp.id : null });
    setBusy(false);
    if (j) router.push(`/health-safety/cpps/${j.id}`);
  }
  return (
    <Modal title={copy ? "Copy to the next venue" : "Plan for another venue"} onClose={onClose}>
      <div className="space-y-3">
        {data.venuesLeft.length === 0 ? <p className="text-sm m-0" style={muted}>Every venue on this show already has a plan. Add tour stops on the production&apos;s Tour tab.</p> : (
          <label className="block text-xs font-semibold" style={muted}>Venue
            <select className={field + " mt-1"} style={fieldStyle} value={stop} onChange={e => setStop(e.target.value)}>
              {data.venuesLeft.map(v => <option key={v.tourStopId ?? "own"} value={v.tourStopId ?? ""}>{v.venueName}{v.getIn ? ` · ${v.getIn}` : ""}</option>)}
            </select>
          </label>
        )}
        <p className="text-xs m-0" style={muted}>{copy ? `A copy of ${data.cpp.venueName}'s plan with the new venue's location and dates. Change what differs, then sign it.` : "Starts from the template, filled in from the production."}</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" disabled={busy || data.venuesLeft.length === 0} onClick={go} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{copy ? "Copy" : "Start"}</button>
        </div>
      </div>
    </Modal>
  );
}

export default function CppEditorView({ data }: { data: CppDetail }) {
  const router = useRouter();
  const c = data.cpp;
  const initial = useMemo(() => JSON.stringify({ d: c.data, rep: { name: c.clientRepName ?? "", contact: c.clientRepContact ?? "" } }), [c]);
  const [f, setF] = useState(() => JSON.parse(initial) as { d: CppData; rep: { name: string; contact: string } });
  const [part, setPart] = useState(0);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<null | "copy" | "new">(null);
  const dirty = JSON.stringify(f) !== initial;
  const set: SetPart = p => setF(x => ({ ...x, d: { ...x.d, ...p } }));
  const problems = cppProblems({ ...f.d, risks: f.d.risks.map(r => ({ ...r, needTo: r.needTo.filter(Boolean) })) });
  const back = `/productions/${data.pack.productionId}?section=hs`;

  async function save() {
    if (c.clientAt && !await confirmDialog(`It's signed. Saving a change takes the sign-off off and makes version ${c.version + 1}. Save?`)) return;
    setBusy(true);
    const j = await send(`/api/hs/cpps/${c.id}`, "PUT", { data: { ...f.d, risks: f.d.risks.map(r => ({ ...r, needTo: r.needTo.filter(x => x.trim()) })) }, clientRepName: f.rep.name, clientRepContact: f.rep.contact });
    setBusy(false);
    if (j) router.refresh();
  }
  async function pdf() {
    const { buildCppPdf } = await import("@/lib/hsCppPdf");
    const doc = await buildCppPdf({ ...data, cpp: { ...c, data: f.d, clientRepName: f.rep.name || null, clientRepContact: f.rep.contact || null } });
    doc.save(`CPP ${data.pack.show} ${c.venueName} v${c.version}.pdf`.replace(/[\\/:*?"<>|]/g, " "));
  }
  async function remove() {
    if (!await confirmDialog(`Remove the plan for ${c.venueName}? This can't be undone.`)) return;
    if (await send(`/api/hs/cpps/${c.id}`, "DELETE")) router.push(back);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0">
          <p className="text-xs m-0" style={muted}><Link href={back} className="text-blue-300 hover:underline">{data.pack.show} H&amp;S pack</Link></p>
          <h2 className="text-xl font-bold text-white m-0 mt-1">Construction Phase Plan</h2>
          <p className="text-sm m-0 mt-1" style={muted}>{data.pack.show} · CDM 2015 · one plan per venue, from PSG&apos;s CPP template · v{c.version} · <span className="text-xs font-bold px-2 py-0.5" style={c.status === "signed" ? good : c.status === "draft" ? draft : wait}>{c.status === "draft" ? "Draft" : c.status === "review" ? "With reviewer" : PACK_STATUS_LABEL[c.status]}</span></p>
        </div>
        <button type="button" onClick={() => setAdding("copy")} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Copy to next venue</button>
        <button type="button" onClick={pdf} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Export PDF</button>
        <button type="button" onClick={save} disabled={busy || !dirty} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Saving…" : dirty ? "Save" : "Saved"}</button>
      </div>

      <nav aria-label="Venues" className="flex flex-wrap gap-1.5">
        {data.plans.map(p => (
          <Link key={p.id} href={`/health-safety/cpps/${p.id}`} aria-current={p.id === c.id ? "page" : undefined} className="px-3 py-1.5 text-xs font-bold no-underline"
            style={p.id === c.id ? primary : { border: "1px solid #22307A", color: "var(--psg-muted)" }}>{p.venueName}{p.getIn ? ` · ${p.getIn}` : ""}</Link>
        ))}
        {data.venuesLeft.length > 0 && <button type="button" onClick={() => setAdding("new")} className="px-3 py-1.5 text-xs font-bold" style={{ border: "1px dashed #22307A", color: "var(--psg-muted)" }}>+ Venue</button>}
      </nav>

      <div className="rounded-lg border" style={card}>
        <div role="tablist" aria-label="Parts" className="flex flex-wrap border-b" style={{ borderColor: "var(--psg-card-border)" }}>
          {PARTS.map((p, i) => (
            <button key={p} type="button" role="tab" aria-selected={part === i} onClick={() => setPart(i)} className="px-4 py-2.5 text-sm font-semibold bg-transparent"
              style={part === i ? { color: "#fff", borderBottom: "3px solid #C9D2F0" } : { color: "var(--psg-muted)", borderBottom: "3px solid transparent" }}>{i + 1} {p}</button>
          ))}
        </div>
        <div className="p-4" role="tabpanel">
          {part === 0 && <PartPlan d={f.d} set={set} />}
          {part === 1 && <PartTogether d={f.d} set={set} />}
          {part === 2 && <PartRisks d={f.d} set={set} />}
          {part === 3 && <PartSignoff data={data} rep={f.rep} setRep={rep => setF(x => ({ ...x, rep }))} saved={!dirty} onDone={() => router.refresh()} />}
        </div>
      </div>
      {problems.length > 0 && part !== 3 && <ul className="text-xs m-0 pl-5" style={{ color: "#F2C46B" }}>{problems.map(p => <li key={p}>{p}</li>)}</ul>}
      <p className="text-xs m-0 text-right"><button type="button" onClick={remove} className="text-red-300 hover:underline bg-transparent">Remove this plan</button></p>
      {adding && <AddVenue data={data} copy={adding === "copy"} onClose={() => setAdding(null)} />}
    </div>
  );
}
