"use client";

// The applicants board's dialogs (build plan stage 3, 10 Dec 2026): email ticked people, disqualify
// them with a reason and an email, add someone by hand, switch the job's stages on or off, and one
// applicant's side panel with their log.
import { useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import type { RecBoard } from "@/lib/recruitmentBoard";
import { Btn, card, field, fieldStyle, muted, plural } from "../../../recUi";

type A = RecBoard["applicants"][number];
type Tpl = RecBoard["templates"][number];
type Stage = RecBoard["stages"][number];

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,6,30,0.7)" }} onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`w-full ${wide ? "max-w-2xl" : "max-w-lg"} max-h-[90vh] overflow-y-auto rounded-xl border p-4 space-y-3`} style={{ ...card, backgroundColor: "#000C3B" }}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white m-0">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="bg-transparent border-0 text-lg" style={muted}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

const L = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block text-xs space-y-1" style={muted}><span>{label}</span>{children}</label>
);
const names = (people: A[]) => (people.length <= 3 ? people.map(p => p.name).join(", ") : `${people.slice(0, 2).map(p => p.name).join(", ")} and ${people.length - 2} more`);

function MessageFields({ templates, subject, body, setSubject, setBody, none }: { templates: Tpl[]; subject: string; body: string; setSubject: (s: string) => void; setBody: (s: string) => void; none?: React.ReactNode }) {
  return (
    <>
      <L label="Start from a template">
        <select className={field} style={fieldStyle} defaultValue="" onChange={e => { const t = templates.find(x => String(x.id) === e.target.value); if (t) { setSubject(t.subject); setBody(t.body); } }}>
          <option value="">Choose…</option>
          {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </L>
      {none}
      <L label="Subject"><input className={field} style={fieldStyle} value={subject} maxLength={200} onChange={e => setSubject(e.target.value)} /></L>
      <L label="Message"><textarea className={field} style={{ ...fieldStyle, minHeight: 180 }} value={body} maxLength={20000} onChange={e => setBody(e.target.value)} /></L>
      <p className="text-xs m-0" style={muted}>{"{first_name}"}, {"{job_title}"} and {"{company}"} are filled in for each person. Sent from the recruitment address, one email each.</p>
    </>
  );
}

export function EmailDialog({ people, templates, busy, onClose, onSend }: { people: A[]; templates: Tpl[]; busy: boolean; onClose: () => void; onSend: (p: { subject: string; body: string }) => void }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  return (
    <Modal title={`Email ${plural(people.length, "applicant")}`} onClose={onClose} wide>
      <p className="text-sm m-0 text-white">To: {names(people)}</p>
      <MessageFields templates={templates} subject={subject} body={body} setSubject={setSubject} setBody={setBody} />
      <div className="flex gap-2"><Btn kind="primary" disabled={busy || !subject.trim() || !body.trim()} onClick={() => onSend({ subject, body })}>{busy ? "Sending…" : "Send"}</Btn><Btn onClick={onClose}>Cancel</Btn></div>
    </Modal>
  );
}

export function DisqualifyDialog({ people, reasons, templates, busy, onClose, onSend }: { people: A[]; reasons: string[]; templates: Tpl[]; busy: boolean; onClose: () => void; onSend: (p: Record<string, unknown>) => void }) {
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [noEmail, setNoEmail] = useState(false);
  const [subject, setSubject] = useState(templates[0]?.subject ?? "");
  const [body, setBody] = useState(templates[0]?.body ?? "");
  const why = reason === "Other" ? other.trim() : reason;
  return (
    <Modal title={`Disqualify ${plural(people.length, "applicant")}`} onClose={onClose} wide>
      <p className="text-sm m-0 text-white">{names(people)}</p>
      <L label="Reason (kept on their record, not sent to them)">
        <select className={field} style={fieldStyle} value={reason} onChange={e => setReason(e.target.value)}>
          <option value="">Choose…</option>
          {reasons.map(r => <option key={r}>{r}</option>)}
        </select>
      </L>
      {reason === "Other" && <L label="The reason"><input className={field} style={fieldStyle} value={other} maxLength={300} onChange={e => setOther(e.target.value)} /></L>}
      <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={noEmail} onChange={e => setNoEmail(e.target.checked)} /> No email (for example, they withdrew)</label>
      {!noEmail && <MessageFields templates={templates} subject={subject} body={body} setSubject={setSubject} setBody={setBody} />}
      <div className="flex gap-2">
        <Btn kind="primary" disabled={busy || !why || (!noEmail && (!subject.trim() || !body.trim()))} onClick={() => onSend(noEmail ? { reason: why, email: "none" } : { reason: why, subject, body })}>{busy ? "Working…" : noEmail ? "Disqualify" : "Disqualify and email"}</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  );
}

export function AddApplicantDialog({ jobId, onClose, onAdded }: { jobId: number; onClose: () => void; onAdded: () => void }) {
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const r = await fetch(`/api/recruitment/jobs/${jobId}/applicants`, { method: "POST", body: new FormData(e.currentTarget) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(d.error ?? "That didn't work.");
    onAdded();
  };
  return (
    <Modal title="Add an applicant" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <L label="Name"><input name="name" required maxLength={120} className={field} style={fieldStyle} /></L>
        <L label="Email"><input name="email" type="email" required maxLength={200} className={field} style={fieldStyle} /></L>
        <L label="Phone (optional)"><input name="phone" maxLength={40} className={field} style={fieldStyle} /></L>
        <L label="Where they came from">
          <select name="source" className={field} style={fieldStyle} defaultValue="referral">
            <option value="referral">Referral</option><option value="hub">Sent their CV to us</option><option value="indeed">Indeed</option><option value="linkedin">LinkedIn</option>
          </select>
        </L>
        <L label="How long we may keep their details (ask them)">
          <select name="consent" className={field} style={fieldStyle} defaultValue="job">
            <option value="job">This job only (deleted 6 months after it closes)</option><option value="any">Any job for 12 months (talent pool)</option>
          </select>
        </L>
        <L label="CV (optional): PDF, Word or a photo, up to 10 MB"><input name="cv" type="file" accept=".pdf,.doc,.docx,image/*" className="text-sm text-white" /></L>
        <div className="flex gap-2"><Btn kind="primary" type="submit" disabled={busy}>{busy ? "Adding…" : "Add to New"}</Btn><Btn onClick={onClose}>Cancel</Btn></div>
      </form>
    </Modal>
  );
}

export function StagesDialog({ jobId, stages, inUse, onClose, onSaved }: { jobId: number; stages: Stage[]; inUse: Set<string>; onClose: () => void; onSaved: () => void }) {
  const [off, setOff] = useState(stages.filter(s => !s.on).map(s => s.key as string));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await fetch(`/api/recruitment/jobs/${jobId}/board`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stagesOff: off }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(d.error ?? "That didn't work.");
    onSaved();
  };
  return (
    <Modal title="Stages for this job" onClose={onClose}>
      <p className="text-xs m-0" style={muted}>Switch off the stages this job doesn&apos;t need. The order stays the same. New and Hired are always on, and so is any stage with someone in it.</p>
      <ul className="m-0 p-0 list-none space-y-1.5">
        {stages.map(s => {
          const locked = s.fixed || inUse.has(s.key);
          return (
            <li key={s.key}>
              <label className="flex items-center gap-2 text-sm text-white">
                <input type="checkbox" checked={!off.includes(s.key)} disabled={locked} onChange={e => setOff(o => (e.target.checked ? o.filter(x => x !== s.key) : [...o, s.key]))} />
                {s.label}{locked && !s.fixed && <span className="text-xs" style={muted}>(has applicants)</span>}
              </label>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2"><Btn kind="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Btn><Btn onClick={onClose}>Cancel</Btn></div>
    </Modal>
  );
}

type LogLine = { at: string; who: string | null; kind: string; text: string };

export function ApplicantPanel({ a, stages, onClose, onMove }: { a: A; stages: Stage[]; onClose: () => void; onMove: (to: string) => void }) {
  const [log, setLog] = useState<LogLine[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/recruitment/applicants/${a.id}/log`, { cache: "no-store" }).then(r => r.json()).then(d => live && setLog(d.log ?? [])).catch(() => live && setLog([]));
    return () => { live = false; };
  }, [a.id]);
  return (
    <Modal title={a.name} onClose={onClose}>
      <p className="text-sm m-0" style={muted}>{a.email} · {a.source} · {a.consent === "any" ? "talent pool (12 months)" : "this job only"}</p>
      <div className="flex flex-wrap gap-2 items-center">
        {a.cvId && <a href={`/api/recruitment/files/${a.cvId}`} target="_blank" rel="noreferrer" className="text-sm font-bold no-underline px-3 py-1.5 border" style={{ color: "#C9D2F0", borderColor: "#C9D2F0" }}>Open CV</a>}
        <select aria-label="Move to" className="text-sm rounded px-2 py-1.5 border" style={fieldStyle} value="" onChange={e => e.target.value && onMove(e.target.value)}>
          <option value="">{a.status === "disqualified" ? "Bring back to…" : "Move to…"}</option>
          {stages.filter(s => a.status === "disqualified" || s.key !== a.stage).map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>
      <a href={`/recruitment/applicants/${a.id}`} className="text-sm font-bold no-underline" style={{ color: "#C9D2F0" }}>Open their full record →</a>
      <h3 className="text-sm font-bold text-white m-0">Log</h3>
      {log === null ? <p className="text-sm m-0" style={muted}>Loading…</p> : (
        <ul className="m-0 p-0 list-none text-sm space-y-1.5">
          {log.map((l, i) => (
            <li key={i}><span style={muted}>{new Date(l.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{l.who ? ` · ${l.who}` : ""}</span><br /><span className="text-white">{l.text}</span></li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

type Setup = import("@/lib/recruitmentRecord").RecJobSetup;

/** The job's hiring team, what happens at each stage (the stage cogs), the task brief and scorecard headings. */
export function SetupDialog({ jobId, onClose }: { jobId: number; onClose: () => void }) {
  const [s, setS] = useState<Setup | null>(null);
  const [criteria, setCriteria] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch(`/api/recruitment/jobs/${jobId}/setup`, { cache: "no-store" }).then(r => r.json()).then((d: Setup) => { setS(d); setCriteria(d.criteria.join("\n")); }).catch(() => null);
  }, [jobId]);
  const save = async () => {
    if (!s) return;
    setBusy(true);
    const r = await fetch(`/api/recruitment/jobs/${jobId}/setup`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ teamIds: s.teamIds, actions: s.actions, taskBrief: s.taskBrief, criteria: criteria.split("\n") }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(d.error ?? "That didn't work.");
    onClose();
  };
  const setAction = (key: string, p: Record<string, unknown>) => s && setS({ ...s, actions: { ...s.actions, [key]: { emailTemplateId: null, emailTeam: false, scorecard: false, ...(s.actions as Record<string, object>)[key], ...p } } });
  return (
    <Modal title="Hiring team and stage actions" onClose={onClose} wide>
      {!s ? <p className="text-sm m-0" style={muted}>Loading…</p> : (
        <>
          <fieldset className="border rounded p-2" style={{ borderColor: "var(--psg-card-border)" }}>
            <legend className="text-xs px-1" style={muted}>Hiring team (with the hiring manager). They&apos;re told when people reach a stage and asked for scorecards.</legend>
            <div className="flex flex-wrap gap-x-3 gap-y-1 max-h-32 overflow-y-auto">
              {s.users.map(u => <label key={u.id} className="text-xs text-white flex items-center gap-1"><input type="checkbox" checked={s.teamIds.includes(u.id) || u.id === s.hiringManagerId} disabled={u.id === s.hiringManagerId} onChange={e => setS({ ...s, teamIds: e.target.checked ? [...s.teamIds, u.id] : s.teamIds.filter(x => x !== u.id) })} />{u.name}{u.id === s.hiringManagerId ? " (hiring manager)" : ""}</label>)}
            </div>
          </fieldset>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className="py-1 font-normal">When someone reaches</th><th className="py-1 font-normal">Email them</th><th className="py-1 font-normal">Tell the team</th><th className="py-1 font-normal">Scorecard</th></tr></thead>
              <tbody>
                {s.stages.filter(x => x.on).map(st => {
                  const v = (s.actions as Record<string, { emailTemplateId: number | null; emailTeam: boolean; scorecard: boolean } | undefined>)[st.key];
                  return (
                    <tr key={st.key} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-1.5 text-white">{st.label}</td>
                      <td className="py-1.5"><select aria-label={`${st.label}: email them`} className="text-xs rounded px-1 py-1 border max-w-[170px]" style={fieldStyle} value={v?.emailTemplateId ?? ""} onChange={e => setAction(st.key, { emailTemplateId: Number(e.target.value) || null })}><option value="">No email</option>{s.templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></td>
                      <td className="py-1.5"><input type="checkbox" aria-label={`${st.label}: tell the team`} checked={!!v?.emailTeam} onChange={e => setAction(st.key, { emailTeam: e.target.checked })} /></td>
                      <td className="py-1.5"><input type="checkbox" aria-label={`${st.label}: ask for scorecards`} checked={!!v?.scorecard} onChange={e => setAction(st.key, { scorecard: e.target.checked })} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <L label="Practical task brief (added under the email sent at Practical task/tests)"><textarea className={field} style={{ ...fieldStyle, minHeight: 110 }} value={s.taskBrief} maxLength={10000} onChange={e => setS({ ...s, taskBrief: e.target.value })} placeholder="What to make or do, what to bring, how long it takes…" /></L>
          <L label="Scorecard headings (one a line, up to 10)"><textarea className={field} style={{ ...fieldStyle, minHeight: 110 }} value={criteria} onChange={e => setCriteria(e.target.value)} /></L>
          <div className="flex gap-2"><Btn kind="primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Btn><Btn onClick={onClose}>Cancel</Btn></div>
        </>
      )}
    </Modal>
  );
}
