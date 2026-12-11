"use client";

// Group H&S stage 3 (board 3, 10 Dec 2026): a risk assessment in the group layout: the same columns
// as the PDF, ratings worked out from the numbers, the editor's checks listed as you go, sign-off
// (assessor then countersign, both with Hub e-sign), who must read it, and the scoring grid.
import { incidentPath, incidentRef } from "@/lib/incidentsCore";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import SignaturePad from "@/components/SignaturePad";
import { bandOf, BAND_COLOUR, BAND_LABEL, firstScoreAbove, type Band } from "@/lib/hsCore";
import { AFFECTED, DISPLAY_LABEL, LIKELIHOOD, LIKELIHOOD_SHORT, SEVERITY, SEVERITY_SHORT, displayStatus, lines, rowScores, signOffProblems, stillHigh, type Affected, type HazardRow } from "@/lib/hsRaCore";
import type { RaDetail } from "@/lib/hsRa";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const day = (d: string | Date | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const dateInput = (d: string | Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");

type Row = Omit<HazardRow, "actionDue"> & { actionDue: string };
const blankRow = (): Row => ({ hazard: "", effects: null, likelihood: 0, severity: 0, controls: null, furtherAction: null, revisedLikelihood: null, revisedSeverity: null, actionOwner: null, actionDue: "", severityReason: null });

function Rating({ n, band }: { n: number | null; band: Band | null }) {
  if (n === null || !band) return <span style={muted}>—</span>;
  const c = BAND_COLOUR[band];
  return <span className="inline-block text-center font-bold text-xs px-1.5 py-1 min-w-[64px]" style={{ background: c.bg, color: c.fg }}>{n} {BAND_LABEL[band].toUpperCase()}</span>;
}
function Btn({ onClick, children, kind = "outline", disabled }: { onClick: () => void; children: React.ReactNode; kind?: "outline" | "primary"; disabled?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={kind === "primary" ? primary : outline}>{children}</button>;
}
function Panel({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={card} aria-label={title}>
      <div className="flex items-center gap-2 mb-2"><h2 className="text-base font-bold text-white m-0 mr-auto">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}
async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  if (!r?.ok) { await alertDialog((await r?.json().catch(() => null))?.error ?? "That didn't save. Try again."); return null; }
  return r.json().catch(() => ({}));
}

export default function RaEditorView({ data }: { data: RaDetail }) {
  const router = useRouter();
  const { ra, bands, me } = data;
  const editable = me.edit && (ra.status === "draft" || ra.status === "to_write");
  const [f, setF] = useState(() => ({
    title: ra.title, location: ra.location ?? "", description: ra.description ?? "", ppe: ra.ppe ?? "", links: ra.links ?? "",
    affected: ra.affected as Affected, reviewDue: dateInput(ra.reviewDue),
    hazards: (ra.hazards.length ? ra.hazards : editable ? [blankRow()] : []).map(h => ({ ...(h as unknown as HazardRow), actionDue: dateInput((h as unknown as HazardRow).actionDue) })) as Row[],
  }));
  const [dirty, setDirty] = useState(false);
  const [signing, setSigning] = useState<null | "assessor" | "countersign">(null);
  const [readersOpen, setReadersOpen] = useState(false);
  const set = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setDirty(true); };
  const setRow = (i: number, patch: Partial<Row>) => set({ hazards: f.hazards.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  const check = useMemo(() => ({ ...f, hazards: f.hazards.map(h => ({ ...h, actionDue: h.actionDue || null })) }), [f]);
  const problems = signOffProblems(check, bands);
  const high = stillHigh(check.hazards, bands);
  const status = displayStatus({ ...ra, hazards: check.hazards }, bands);
  const refresh = () => router.refresh();

  async function save() {
    const ok = await send(`/api/hs/ras/${ra.id}`, "PUT", { ...f, hazards: f.hazards.map(h => ({ ...h, actionDue: h.actionDue || null })), reviewDue: f.reviewDue || null });
    if (ok) { setDirty(false); refresh(); }
    return !!ok;
  }
  async function act(action: "review" | "archive" | "restore") {
    const words = { review: "Start a review? It goes back to draft: both signatures and everyone's read signatures are cleared, and it must be signed and read again.", archive: "Archive this assessment? It leaves the register (tick Show archived to see it).", restore: "Bring it back as a draft?" };
    if (!(await confirmDialog(words[action]))) return;
    if (await send(`/api/hs/ras/${ra.id}/status`, "POST", { action })) refresh();
  }
  async function remove() {
    if (!(await confirmDialog(`Delete ${ra.ref}? This can't be undone.`))) return;
    if (await send(`/api/hs/ras/${ra.id}`, "DELETE")) router.push(back.href);
  }
  // Stage 7: a show's RA goes back to the show's H&S pack; a library RA to Show RAMS and CPPs
  const back = ra.pack ? { href: `/productions/${ra.pack.productionId}?section=hs`, label: `${ra.pack.production.name} H&S pack` } : ra.library ? { href: "/health-safety/show-rams", label: "Show RAMS and CPPs" } : { href: "/health-safety/risk-assessments", label: "Risk assessments" };

  async function pdf() {
    const { buildRaPdf } = await import("@/lib/hsRaPdf");
    const doc = await buildRaPdf({ ...data, ra: { ...ra, ...f, reviewDue: f.reviewDue || null, hazards: check.hazards } as unknown as RaDetail["ra"] });
    doc.save(`${ra.ref} ${f.title}.pdf`.replace(/[\\/:*?"<>|]/g, " "));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0">
          <p className="text-xs m-0" style={muted}><Link href={back.href} className="text-blue-300 hover:underline">{back.label}</Link> · {ra.company.name}{ra.library ? " · library of show RAs" : ""}{ra.importedFrom ? ` · imported from ${ra.importedFrom}` : ""}</p>
          <h2 className="text-xl font-bold text-white m-0 mt-1">{ra.ref} · {f.title || "Untitled"}</h2>
          <span className="inline-block mt-1 text-xs font-bold px-2 py-0.5" style={status === "signed" ? { background: "#123B2C", color: "#7FE0A8" } : status === "draft" ? { background: "#1E2A55", color: "#C9D2F0" } : status === "assessed" ? { background: "#2A2410", color: "#F2C46B" } : { background: "#3A1820", color: "#FFB4A8" }}>{DISPLAY_LABEL[status]}</span>
          {ra.reviewDue && ra.status === "current" && <span className="text-xs ml-2" style={muted}>Review by {day(ra.reviewDue)}, or after any incident</span>}
          {ra.reviewReason && <p className="text-sm m-0 mt-2 px-3 py-2 rounded" style={{ background: "#3A1820", color: "#FFB4A8" }}>Reopened: {ra.reviewReason}. {ra.status === "current" ? "Start a review, then sign it again." : "Sign it again when it's reviewed."}</p>}
          {ra.incidents.length > 0 && <p className="text-xs m-0 mt-1" style={muted}>Incidents linked to it: {ra.incidents.map((i, n) => <span key={i.id}>{n ? ", " : ""}<Link href={incidentPath(i)} className="text-blue-300 hover:underline">{incidentRef(i)}</Link></span>)}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn onClick={pdf}>Export PDF</Btn>
          {editable && <Btn kind="primary" onClick={save} disabled={!dirty}>{dirty ? "Save" : "Saved"}</Btn>}
          {me.edit && ra.status === "current" && <Btn onClick={() => act("review")}>Start review</Btn>}
          {me.edit && ra.status !== "archived" && ra.status !== "to_write" && <Btn onClick={() => act("archive")}>Archive</Btn>}
          {me.edit && ra.status === "archived" && <Btn onClick={() => act("restore")}>Restore</Btn>}
          {me.edit && ra.status !== "current" && <Btn onClick={remove}>Delete</Btn>}
        </div>
      </div>

      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_340px] items-start">
        <div className="space-y-4 min-w-0">
          <Panel title="Hazards">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-[1000px]">
                <thead>
                  <tr className="text-left text-[11px] align-bottom" style={muted}>
                    <th className="font-bold py-1.5 pr-2 w-[14%]">Hazard</th><th className="font-bold py-1.5 pr-2 w-[12%]">Possible harm</th>
                    <th className="font-bold py-1.5 pr-1" title="Likelihood">L</th><th className="font-bold py-1.5 pr-1" title="Severity">S</th><th className="font-bold py-1.5 pr-2">Risk before</th>
                    <th className="font-bold py-1.5 pr-2 w-[26%]">Control measures <span className="font-normal">(one a line)</span></th><th className="font-bold py-1.5 pr-2 w-[18%]">Further action / review</th>
                    <th className="font-bold py-1.5 pr-1" title="Revised likelihood">L</th><th className="font-bold py-1.5 pr-1" title="Revised severity">S</th><th className="font-bold py-1.5 pr-2">Risk after</th>
                    {editable && <th className="sr-only">Remove</th>}
                  </tr>
                </thead>
                <tbody>
                  {f.hazards.map((h, i) => {
                    const s = rowScores(h, bands);
                    const dropped = !!h.revisedSeverity && !!h.severity && h.revisedSeverity < h.severity;
                    return (
                      <tr key={i} className="align-top" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                        {editable ? <>
                          <td className="py-2 pr-2"><textarea aria-label={`Hazard ${i + 1}`} rows={3} className={field} style={fieldStyle} value={h.hazard} onChange={e => setRow(i, { hazard: e.target.value })} /></td>
                          <td className="py-2 pr-2"><textarea aria-label={`Possible harm ${i + 1}`} rows={3} className={field} style={fieldStyle} value={h.effects ?? ""} onChange={e => setRow(i, { effects: e.target.value })} /></td>
                          <td className="py-2 pr-1"><ScorePick label={`Likelihood ${i + 1}`} value={h.likelihood} words={LIKELIHOOD} onChange={v => setRow(i, { likelihood: v ?? 0 })} /></td>
                          <td className="py-2 pr-1"><ScorePick label={`Severity ${i + 1}`} value={h.severity} words={SEVERITY} onChange={v => setRow(i, { severity: v ?? 0 })} /></td>
                        </> : <>
                          <td className="py-2 pr-2 text-white whitespace-pre-line">{h.hazard}</td><td className="py-2 pr-2 whitespace-pre-line" style={h.effects ? { color: "#fff" } : muted}>{h.effects || "—"}</td>
                          <td className="py-2 pr-1 text-white">{h.likelihood || "—"}</td><td className="py-2 pr-1 text-white">{h.severity || "—"}</td>
                        </>}
                        <td className="py-2 pr-2"><Rating n={s.before} band={s.beforeBand} /></td>
                        {editable ? <>
                          <td className="py-2 pr-2"><textarea aria-label={`Control measures ${i + 1}`} rows={5} className={field} style={fieldStyle} value={h.controls ?? ""} onChange={e => setRow(i, { controls: e.target.value })} /></td>
                          <td className="py-2 pr-2 space-y-1">
                            <textarea aria-label={`Further action ${i + 1}`} rows={3} className={field} style={fieldStyle} value={h.furtherAction ?? ""} onChange={e => setRow(i, { furtherAction: e.target.value })} />
                            <input aria-label={`Action owner ${i + 1}`} placeholder="Owner" className={field} style={fieldStyle} value={h.actionOwner ?? ""} maxLength={120} onChange={e => setRow(i, { actionOwner: e.target.value })} />
                            <input aria-label={`Action due ${i + 1}`} type="date" className={field} style={fieldStyle} value={h.actionDue} onChange={e => setRow(i, { actionDue: e.target.value })} />
                          </td>
                          <td className="py-2 pr-1"><ScorePick label={`Revised likelihood ${i + 1}`} value={h.revisedLikelihood} words={LIKELIHOOD} onChange={v => setRow(i, { revisedLikelihood: v })} /></td>
                          <td className="py-2 pr-1"><ScorePick label={`Revised severity ${i + 1}`} value={h.revisedSeverity} words={SEVERITY} onChange={v => setRow(i, { revisedSeverity: v })} /></td>
                        </> : <>
                          <td className="py-2 pr-2"><ul className="m-0 pl-4 text-white">{lines(h.controls).map((l, j) => <li key={j}>{l}</li>)}</ul></td>
                          <td className="py-2 pr-2 text-white whitespace-pre-line">{h.furtherAction || <span style={muted}>—</span>}{(h.actionOwner || h.actionDue) && <span className="block text-xs mt-1" style={muted}>{[h.actionOwner, h.actionDue ? `by ${day(h.actionDue)}` : null].filter(Boolean).join(" ")}</span>}</td>
                          <td className="py-2 pr-1 text-white">{h.revisedLikelihood ?? "—"}</td><td className="py-2 pr-1 text-white">{h.revisedSeverity ?? "—"}</td>
                        </>}
                        <td className="py-2 pr-2 min-w-[130px]">
                          <Rating n={s.after} band={s.afterBand} />
                          {dropped && (editable
                            ? <input aria-label={`Why severity drops ${i + 1}`} placeholder="Why does severity drop?" className={`${field} mt-1 text-xs`} style={fieldStyle} value={h.severityReason ?? ""} maxLength={500} onChange={e => setRow(i, { severityReason: e.target.value })} />
                            : h.severityReason && <span className="block text-xs mt-1" style={muted}>Severity drops: {h.severityReason}</span>)}
                        </td>
                        {editable && <td className="py-2"><button type="button" aria-label={`Remove hazard ${i + 1}`} className="text-red-300 px-1" onClick={() => set({ hazards: f.hazards.filter((_, j) => j !== i) })}>×</button></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {editable && <div className="mt-2"><Btn onClick={() => set({ hazards: [...f.hazards, blankRow()] })}>+ Add hazard</Btn></div>}
          </Panel>

          {(editable || (ra.status === "draft" && problems.length > 0) || (ra.status === "current" && !ra.counterAt && problems.length > 0)) && (
            <Panel title={problems.length ? "Before it can be signed" : "Ready to sign"}>
              {problems.length ? <ul className="m-0 pl-5 text-sm" style={{ color: "#F2C46B" }}>{problems.map((p, i) => <li key={i}>{p.text}</li>)}</ul>
                : <p className="text-sm m-0" style={{ color: "#7FE0A8" }}>Every field is filled and the checks are met.{high ? " It's still HIGH after controls, so a director (an admin) must countersign it." : ""}</p>}
            </Panel>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-1 items-start min-w-0">
          <Panel title="Assessment">
            {editable ? (
              <div className="space-y-2">
                <label className="block text-xs" style={muted}>Activity<input className={`${field} mt-1`} style={fieldStyle} value={f.title} maxLength={160} onChange={e => set({ title: e.target.value })} /></label>
                <label className="block text-xs" style={muted}>Location<input className={`${field} mt-1`} style={fieldStyle} value={f.location} maxLength={160} onChange={e => set({ location: e.target.value })} /></label>
                <label className="block text-xs" style={muted}>Description of the activity<textarea rows={4} className={`${field} mt-1`} style={fieldStyle} value={f.description} maxLength={8000} onChange={e => set({ description: e.target.value })} /></label>
                <fieldset className="border-0 p-0 m-0">
                  <legend className="text-xs mb-1" style={muted}>Who is affected</legend>
                  {AFFECTED.map(a => (
                    <div key={a.key} className="flex items-center justify-between gap-2 py-0.5 text-sm text-white">
                      <span>{a.label}</span>
                      <span className="flex gap-1">{([true, false] as const).map(v => (
                        <button key={String(v)} type="button" aria-pressed={f.affected[a.key] === v} onClick={() => set({ affected: { ...f.affected, [a.key]: v } })} className="text-xs font-bold px-2 py-0.5"
                          style={f.affected[a.key] === v ? primary : { border: "1px solid var(--psg-card-border)", color: "var(--psg-muted)" }}>{v ? "Yes" : "No"}</button>
                      ))}</span>
                    </div>
                  ))}
                </fieldset>
                <label className="block text-xs" style={muted}>PPE<input className={`${field} mt-1`} style={fieldStyle} value={f.ppe} maxLength={500} onChange={e => set({ ppe: e.target.value })} /></label>
                <label className="block text-xs" style={muted}>Links (other assessments, site maps)<input className={`${field} mt-1`} style={fieldStyle} value={f.links} maxLength={500} onChange={e => set({ links: e.target.value })} /></label>
                <label className="block text-xs" style={muted}>Next review (blank = a year after it&apos;s countersigned)<input type="date" className={`${field} mt-1`} style={fieldStyle} value={f.reviewDue} onChange={e => set({ reviewDue: e.target.value })} /></label>
              </div>
            ) : (
              <dl className="m-0 grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-sm">
                {([["Ref", ra.ref], ["Company", ra.company.name], ["Location", ra.location], ["Description", ra.description], ["Who is affected", AFFECTED.filter(a => ra.affected[a.key]).map(a => a.label).join(", ") || (AFFECTED.some(a => ra.affected[a.key] === false) ? "None listed" : null)], ["PPE", ra.ppe], ["Links", ra.links], ["Next review", ra.reviewDue ? `${day(ra.reviewDue)}, or after any incident` : null]] as [string, string | null][]).map(([k, v]) => (
                  <div key={k} className="contents"><dt style={muted}>{k}</dt><dd className="m-0 whitespace-pre-line" style={v ? { color: "#fff" } : muted}>{v || "—"}</dd></div>
                ))}
              </dl>
            )}
          </Panel>

          <Panel title="Sign-off">
            <SignRow label="Assessed by" name={ra.assessedName} pos={ra.assessedPosition} at={ra.assessedAt} paper={!!ra.importedFrom && !ra.assessedSignature} />
            <SignRow label="Countersigned" name={ra.counterName} pos={ra.counterPosition} at={ra.counterAt} paper={false} />
            <div className="flex flex-wrap gap-2 mt-2">
              {me.edit && ra.status === "draft" && !ra.assessedAt && <Btn kind="primary" disabled={dirty || problems.length > 0} onClick={() => setSigning("assessor")}>Sign as assessor</Btn>}
              {me.edit && ra.assessedAt && !ra.counterAt && (ra.status === "draft" || ra.status === "current") && (
                <Btn kind="primary" disabled={dirty || problems.length > 0 || ra.assessedById === me.id || (high && !me.admin)} onClick={() => setSigning("countersign")}>Countersign</Btn>
              )}
            </div>
            {dirty && <p className="text-xs m-0 mt-2" style={muted}>Save your changes before signing.</p>}
            {me.edit && ra.assessedAt && !ra.counterAt && ra.assessedById === me.id && <p className="text-xs m-0 mt-2" style={muted}>Someone other than the assessor countersigns it.</p>}
            {me.edit && high && !me.admin && ra.assessedAt && !ra.counterAt && <p className="text-xs m-0 mt-2" style={{ color: "#FFB4A8" }}>Still HIGH after controls: only a director (an admin) can countersign it.</p>}
            {editable && ra.assessedAt && <p className="text-xs m-0 mt-2" style={muted}>Saving a change takes the assessor&apos;s signature off: they sign what&apos;s there.</p>}
          </Panel>

          <Readers data={data} open={readersOpen} setOpen={setReadersOpen} onChange={refresh} />

          <Panel title="Scoring">
            <p className="text-xs m-0 mb-2" style={muted}>Likelihood × severity, 1–5 each. One scale for the whole group.</p>
            <table className="border-collapse text-xs text-center" aria-label="Scoring grid">
              <thead><tr><th className="w-8" />{SEVERITY_SHORT.map((s, i) => <th key={s} className="w-9 py-1 font-bold" title={SEVERITY[i]} style={muted}>{s}</th>)}</tr></thead>
              <tbody>{LIKELIHOOD_SHORT.map((l, r) => (
                <tr key={l}><th className="font-bold pr-1" title={LIKELIHOOD[r]} style={muted}>{l}</th>
                  {SEVERITY_SHORT.map((_, c) => { const n = (r + 1) * (c + 1), b = BAND_COLOUR[bandOf(n, bands)]; return <td key={c} className="w-9 h-7 font-bold" style={{ background: b.bg, color: b.fg, border: "1px solid rgba(0,0,0,0.25)" }}>{n}</td>; })}
                </tr>
              ))}</tbody>
            </table>
            <p className="text-xs m-0 mt-2" style={muted}>Low 1–{bands.lowMax}: routine · Medium {firstScoreAbove(bands.lowMax)}–{bands.mediumMax}: action plan · High {firstScoreAbove(bands.mediumMax)}–25: act now, tell the PM or site lead.</p>
          </Panel>
        </div>
      </div>

      {signing && <SignDialog raId={ra.id} as={signing} onClose={() => setSigning(null)} onDone={() => { setSigning(null); refresh(); }} />}
    </div>
  );
}

function ScorePick({ label, value, words, onChange }: { label: string; value: number | null; words: readonly string[]; onChange: (v: number | null) => void }) {
  return (
    <select aria-label={label} className="text-sm rounded px-1 py-1.5 border" style={fieldStyle} value={value || ""} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">–</option>{words.map((w, i) => <option key={w} value={i + 1} title={w}>{i + 1}</option>)}
    </select>
  );
}

function SignRow({ label, name, pos, at, paper }: { label: string; name: string | null; pos: string | null; at: string | Date | null; paper: boolean }) {
  return (
    <div className="flex justify-between gap-3 py-2 text-sm" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
      <span style={muted}>{label}</span>
      <span className="text-right" style={name ? { color: "#fff" } : muted}>{name ? `${name}${pos ? `, ${pos}` : ""}` : "Not yet"}{at && <span className="block text-xs" style={muted}>{paper ? "Signed on paper" : "Signed in the Hub"} · {day(at)}</span>}</span>
    </div>
  );
}

function SignDialog({ raId, as, onClose, onDone }: { raId: number; as: "assessor" | "countersign"; onClose: () => void; onDone: () => void }) {
  const [signature, setSignature] = useState<string | null>(null);
  const [position, setPosition] = useState(as === "countersign" ? "Director" : "");
  const [busy, setBusy] = useState(false);
  async function sign() {
    setBusy(true);
    const ok = await send(`/api/hs/ras/${raId}/sign`, "POST", { as, signature, position });
    setBusy(false);
    if (ok) onDone();
  }
  return (
    <Modal title={as === "assessor" ? "Sign as the assessor" : "Countersign"} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm m-0" style={muted}>{as === "assessor" ? "You're confirming you assessed this activity and the controls are right. Then someone else countersigns it." : "Countersigning puts it in force for a year, and everyone on the read list is asked to read and sign it."}</p>
        <label className="block text-xs" style={muted}>Your position<input className={`${field} mt-1`} style={fieldStyle} value={position} maxLength={120} onChange={e => setPosition(e.target.value)} /></label>
        <div className="bg-white p-2 rounded"><SignaturePad label="Sign here" onChange={setSignature} mine /></div>
        <Btn kind="primary" disabled={!signature || !position.trim() || busy} onClick={sign}>{busy ? "Signing…" : as === "assessor" ? "Sign" : "Countersign"}</Btn>
      </div>
    </Modal>
  );
}

function Readers({ data, open, setOpen, onChange }: { data: RaDetail; open: boolean; setOpen: (v: boolean) => void; onChange: () => void }) {
  const { ra, me } = data;
  const [tick, setTick] = useState(false);
  const [paperFor, setPaperFor] = useState<number | null>(null);
  const [paperDate, setPaperDate] = useState(() => new Date().toISOString().slice(0, 10));
  const signed = ra.readers.filter(r => r.signedAt).length;
  const myRow = ra.readers.find(r => r.userId === me.id);
  async function readIt() { if (await send(`/api/hs/ras/${ra.id}/readers`, "POST", { confirm: true })) onChange(); }
  async function paper(readerId: number, signedOn: string | null) { if (await send(`/api/hs/ras/${ra.id}/readers`, "PATCH", { readerId, signedOn })) { setPaperFor(null); onChange(); } }
  return (
    <Panel title="Who must read it" aside={me.edit && <Btn onClick={() => setOpen(true)}>Edit</Btn>}>
      {ra.status === "current" && myRow && !myRow.signedAt && (
        <div className="border p-3 mb-2 space-y-2" style={{ borderColor: "#F2C46B" }}>
          <label className="flex gap-2 items-start text-sm text-white"><input type="checkbox" checked={tick} onChange={e => setTick(e.target.checked)} className="mt-1" />I have read and understood this risk assessment.</label>
          <Btn kind="primary" disabled={!tick} onClick={readIt}>Sign</Btn>
        </div>
      )}
      {ra.readers.length ? (
        <>
          <p className="text-xs m-0 mb-1" style={muted}>{ra.status === "current" ? `${signed} of ${ra.readers.length} read` : "They're asked to sign once it's countersigned."}</p>
          <ul className="m-0 p-0 list-none">
            {ra.readers.map(r => (
              <li key={r.id} className="py-1.5 text-sm" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                <div className="flex justify-between gap-2">
                  <span className="text-white min-w-0">{r.name}{r.position && <span className="text-xs" style={muted}> · {r.position}</span>}</span>
                  <span className="text-xs text-right whitespace-nowrap" style={r.signedAt ? { color: "#7FE0A8" } : muted}>{r.signedAt ? `${r.via === "paper" ? "On paper" : "Signed"} ${day(r.signedAt)}` : "Not yet"}</span>
                </div>
                {me.edit && ra.status === "current" && (r.signedAt ? r.via === "paper" && <button type="button" className="text-xs text-blue-300 hover:underline" onClick={() => paper(r.id, null)}>Clear paper signature</button>
                  : paperFor === r.id ? (
                    <span className="flex gap-1 items-center mt-1"><input type="date" aria-label={`Date ${r.name} signed`} className="text-xs rounded px-1 py-1 border" style={fieldStyle} value={paperDate} onChange={e => setPaperDate(e.target.value)} /><Btn onClick={() => paper(r.id, paperDate)}>Save</Btn></span>
                  ) : <button type="button" className="text-xs text-blue-300 hover:underline" onClick={() => setPaperFor(r.id)}>Signed on paper…</button>)}
              </li>
            ))}
          </ul>
        </>
      ) : <p className="text-sm m-0" style={muted}>Nobody listed yet.</p>}
      {ra.status === "current" && !myRow && <button type="button" className="text-xs text-blue-300 hover:underline mt-2" onClick={readIt}>I&apos;ve read it: sign</button>}
      {open && <ReadersEditor data={data} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onChange(); }} />}
    </Panel>
  );
}

function ReadersEditor({ data, onClose, onSaved }: { data: RaDetail; onClose: () => void; onSaved: () => void }) {
  const [rows, setRows] = useState(data.ra.readers.map(r => ({ userId: r.userId ? String(r.userId) : "", name: r.userId ? "" : r.name, position: r.position ?? "" })));
  const [busy, setBusy] = useState(false);
  const setRow = (i: number, k: "userId" | "name" | "position", v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  async function save() {
    setBusy(true);
    const ok = await send(`/api/hs/ras/${data.ra.id}/readers`, "PUT", { readers: rows.map(r => ({ userId: r.userId || null, name: r.name, position: r.position })) });
    setBusy(false);
    if (ok) onSaved();
  }
  return (
    <Modal title="Who must read it" onClose={onClose}>
      <p className="text-xs mt-0" style={muted}>Pick people with a Hub login (they sign in the Hub), or type a name for anyone else and record when they sign on paper.</p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] items-end">
            <label className="text-xs" style={muted}>Hub login<select className={field} style={fieldStyle} value={r.userId} onChange={e => setRow(i, "userId", e.target.value)}><option value="">Someone else</option>{data.staff!.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label className="text-xs" style={muted}>Or their name<input className={field} style={fieldStyle} value={r.name} disabled={!!r.userId} maxLength={120} onChange={e => setRow(i, "name", e.target.value)} /></label>
            <label className="text-xs" style={muted}>Position<input className={field} style={fieldStyle} value={r.position} maxLength={120} onChange={e => setRow(i, "position", e.target.value)} placeholder="e.g. Telehandler operator" /></label>
            <button type="button" aria-label="Remove" className="text-red-300 px-2 py-1.5" onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-3">
        <Btn onClick={() => setRows([...rows, { userId: "", name: "", position: "" }])}>Add someone</Btn>
        <Btn kind="primary" disabled={busy} onClick={save}>Save</Btn>
      </div>
    </Modal>
  );
}
