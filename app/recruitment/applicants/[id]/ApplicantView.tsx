"use client";

// One applicant's record (build plan stage 4, board 4, 10 Dec 2026): their CV in the page, documents,
// answers, experience, stage, emails, the hiring team, interviews, scorecards, tasks, comments and
// everything that's happened, newest first.
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { RecApplicantFull } from "@/lib/recruitmentRecord";
import { Badge, Btn, Panel, day, field, fieldStyle, muted, shortDay } from "../../recUi";
import InterviewPanel from "./InterviewPanel";
import ScorePanel from "./ScorePanel";
import OfferPanel from "./OfferPanel";

type Exp = RecApplicantFull["experience"][number];
const blankExp: Exp = { role: "", company: "", from: "", to: "", note: "" };

export default function ApplicantView({ initial, meId, admin = false }: { initial: RecApplicantFull; meId: number; admin?: boolean }) {
  const router = useRouter();
  const [a, setA] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [cvId, setCvId] = useState(() => initial.files.find(f => f.kind === "cv")?.id ?? initial.files[0]?.id ?? null);
  const [comment, setComment] = useState("");
  const [team, setTeam] = useState("");
  const [task, setTask] = useState({ title: "", dueAt: "", assigneeId: "" });
  const [mail, setMail] = useState<{ subject: string; body: string } | null>(null);
  const [exp, setExp] = useState<Exp[] | null>(null);
  const shown = a.files.find(f => f.id === cvId) ?? null;

  const reload = async () => {
    const r = await fetch(`/api/recruitment/applicants/${a.id}`, { cache: "no-store" });
    if (r.ok) setA(await r.json());
  };
  const post = async (url: string, body: unknown, method = "POST") => {
    setBusy(true);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work."); return false; }
    await reload();
    return d;
  };
  const act = (b: Record<string, unknown>) => post(`/api/recruitment/applicants/${a.id}/actions`, b);
  const move = (to: string) => post(`/api/recruitment/jobs/${a.job.id}/applicants`, { action: "move", ids: [a.id], to });
  const upload = async (e: React.ChangeEvent<HTMLInputElement>, kind: string) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const fd = new FormData();
    fd.append("kind", kind); fd.append("file", f);
    setBusy(true);
    const r = await fetch(`/api/recruitment/applicants/${a.id}/actions`, { method: "POST", body: fd });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(d.error ?? "That didn't work.");
    reload();
  };
  // Admins only (14 Dec): a test entry, or someone who asks for their details to be deleted
  const removeApplicant = async () => {
    if (!(await confirmDialog(`Delete ${a.name} and everything on their record (CV, notes, scores, emails)? This can't be undone.`, { confirmLabel: "Delete", danger: true }))) return;
    setBusy(true);
    const r = await fetch(`/api/recruitment/applicants/${a.id}`, { method: "DELETE" });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(d.error ?? "That didn't work.");
    router.push(`/recruitment/jobs/${a.job.id}/board`);
  };
  const isImage = shown?.mime.startsWith("image/");
  const isPdf = shown?.mime === "application/pdf";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white m-0">{a.name}</h2>
          <p className="text-sm m-0 mt-1 flex flex-wrap items-center gap-2" style={muted}>
            <Link href={`/recruitment/jobs/${a.job.id}/board`} className="no-underline" style={{ color: "#C9D2F0" }}>{a.job.title}</Link> · {a.job.company} · applied {day(a.at)}
            <Badge tone={a.status === "disqualified" ? "bad" : a.status === "hired" ? "good" : "none"}>{a.status === "disqualified" ? `Disqualified at ${a.stageLabel}` : a.stageLabel}</Badge>
          </p>
          {a.reason && <p className="text-xs m-0 mt-1" style={{ color: "#FFB4A8" }}>{a.reason}</p>}
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <select aria-label="Move to" className="text-sm rounded px-2 py-1.5 border" style={fieldStyle} value="" disabled={busy} onChange={e => e.target.value && move(e.target.value)}>
            <option value="">{a.status === "disqualified" ? "Bring back to…" : "Move to…"}</option>
            {a.job.stages.filter(s => a.status === "disqualified" || s.key !== a.stage).map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <Btn onClick={() => setMail({ subject: "", body: "" })}>Email them</Btn>
          {admin && a.status !== "hired" && <Btn onClick={removeApplicant} disabled={busy}>Delete</Btn>}
        </div>
      </div>

      {mail && (
        <Panel title={`Email ${a.name}`} note={`From the recruitment address to ${a.email}. {first_name}, {job_title} and {company} are filled in.`}>
          <div className="space-y-2">
            <select aria-label="Template" className={field} style={fieldStyle} defaultValue="" onChange={e => { const t = a.templates.find(x => String(x.id) === e.target.value); if (t) setMail({ subject: t.subject, body: t.body }); }}>
              <option value="">Start from a template…</option>{a.templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <input aria-label="Subject" placeholder="Subject" className={field} style={fieldStyle} value={mail.subject} maxLength={200} onChange={e => setMail({ ...mail, subject: e.target.value })} />
            <textarea aria-label="Message" className={field} style={{ ...fieldStyle, minHeight: 150 }} value={mail.body} onChange={e => setMail({ ...mail, body: e.target.value })} />
            <div className="flex gap-2">
              <Btn kind="primary" disabled={busy || !mail.subject.trim() || !mail.body.trim()} onClick={async () => { if (await post(`/api/recruitment/jobs/${a.job.id}/applicants`, { action: "email", ids: [a.id], ...mail })) setMail(null); }}>Send</Btn>
              <Btn onClick={() => setMail(null)}>Cancel</Btn>
            </div>
          </div>
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr] items-start">
        <div className="space-y-4 min-w-0">
          <Panel title="CV and documents" actions={<label className="text-sm font-bold px-3 py-1.5 border cursor-pointer" style={{ color: "#C9D2F0", borderColor: "#C9D2F0" }}>+ Add<input type="file" className="hidden" accept=".pdf,.doc,.docx,image/*" onChange={e => upload(e, "other")} /></label>}>
            {a.files.length ? (
              <>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {a.files.map(f => (
                    <span key={f.id} className="inline-flex items-center gap-1 text-xs px-2 py-1 border" style={f.id === cvId ? { borderColor: "#C9D2F0", color: "#fff" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
                      <button type="button" className="bg-transparent border-0 p-0 text-inherit" onClick={() => setCvId(f.id)}>{f.kind === "cv" ? "CV" : f.kind === "work" ? "Work" : "Doc"}: {f.name}</button>
                      <button type="button" aria-label={`Remove ${f.name}`} className="bg-transparent border-0 p-0" style={{ color: "#FFB4A8" }} onClick={async () => { if (await confirmDialog(`Remove ${f.name}?`, { confirmLabel: "Remove", danger: true })) act({ action: "delete_file", fileId: f.id }); }}>×</button>
                    </span>
                  ))}
                </div>
                {shown && (isPdf ? <iframe title={shown.name} src={`/api/recruitment/files/${shown.id}`} className="w-full rounded border" style={{ height: 640, borderColor: "var(--psg-card-border)", background: "#fff" }} />
                  : isImage ? <img src={`/api/recruitment/files/${shown.id}`} alt={shown.name} className="max-w-full rounded" /> /* eslint-disable-line @next/next/no-img-element */
                  : <p className="text-sm m-0" style={muted}>Word files can&apos;t be shown in the page. <a href={`/api/recruitment/files/${shown.id}`} style={{ color: "#C9D2F0" }}>Download {shown.name}</a></p>)}
              </>
            ) : <p className="text-sm m-0" style={muted}>No CV. Add one with + Add.</p>}
          </Panel>

          <Panel title="Details">
            <dl className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5 text-sm m-0">
              <div><dt className="text-xs" style={muted}>Email</dt><dd className="m-0 text-white break-all">{a.email}</dd></div>
              <div><dt className="text-xs" style={muted}>Phone</dt><dd className="m-0 text-white">{a.phone ?? "Not given"}</dd></div>
              {a.address && <div><dt className="text-xs" style={muted}>Address</dt><dd className="m-0 text-white">{a.address}</dd></div>}
              {a.portfolio && <div><dt className="text-xs" style={muted}>Their work</dt><dd className="m-0 break-all"><a href={a.portfolio} target="_blank" rel="noreferrer noopener" style={{ color: "#C9D2F0" }}>{a.portfolio}</a></dd></div>}
              <div><dt className="text-xs" style={muted}>Came from</dt><dd className="m-0 text-white">{a.source}</dd></div>
              <div><dt className="text-xs" style={muted}>Keep their details</dt><dd className="m-0 text-white">{a.consent === "any" ? `Any job, until ${shortDay(a.deleteAfter)}` : "This job only"}</dd></div>
            </dl>
            {a.answers.length > 0 && (
              <ul className="m-0 mt-3 p-0 list-none text-sm space-y-1.5">{a.answers.map((x, i) => <li key={i}><span className="text-xs" style={muted}>{x.q}</span><br /><span className="text-white whitespace-pre-wrap">{x.a}</span></li>)}</ul>
            )}
          </Panel>

          <Panel title="Experience" actions={exp ? undefined : <Btn onClick={() => setExp(a.experience.length ? a.experience : [blankExp])}>Edit</Btn>}>
            {exp ? (
              <div className="space-y-2">
                {exp.map((x, i) => (
                  <div key={i} className="grid gap-1.5 sm:grid-cols-[1fr_1fr_90px_90px_auto] items-center">
                    <input aria-label="Role" placeholder="Role" className={field} style={fieldStyle} value={x.role} onChange={e => setExp(exp.map((y, j) => (j === i ? { ...y, role: e.target.value } : y)))} />
                    <input aria-label="Company" placeholder="Company" className={field} style={fieldStyle} value={x.company} onChange={e => setExp(exp.map((y, j) => (j === i ? { ...y, company: e.target.value } : y)))} />
                    <input aria-label="From" placeholder="From" className={field} style={fieldStyle} value={x.from} onChange={e => setExp(exp.map((y, j) => (j === i ? { ...y, from: e.target.value } : y)))} />
                    <input aria-label="To" placeholder="To" className={field} style={fieldStyle} value={x.to} onChange={e => setExp(exp.map((y, j) => (j === i ? { ...y, to: e.target.value } : y)))} />
                    <button type="button" aria-label="Remove" className="bg-transparent border-0 px-2" style={{ color: "#FFB4A8" }} onClick={() => setExp(exp.filter((_, j) => j !== i))}>×</button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <Btn onClick={() => setExp([...exp, blankExp])}>+ Add a job</Btn>
                  <Btn kind="primary" disabled={busy} onClick={async () => { if (await post(`/api/recruitment/applicants/${a.id}`, { experience: exp }, "PUT")) setExp(null); }}>Save</Btn>
                  <Btn onClick={() => setExp(null)}>Cancel</Btn>
                </div>
              </div>
            ) : a.experience.length ? (
              <ul className="m-0 p-0 list-none text-sm space-y-1">{a.experience.map((x, i) => <li key={i}><span className="text-white font-semibold">{x.role}</span>{x.company && <span style={muted}> · {x.company}</span>}{(x.from || x.to) && <span style={muted}> · {x.from}{x.to ? ` to ${x.to}` : ""}</span>}</li>)}</ul>
            ) : <p className="text-sm m-0" style={muted}>Not added. Copy the main jobs from their CV to compare people.</p>}
          </Panel>

          <Panel title="Log">
            <ul className="m-0 p-0 list-none text-sm space-y-1.5 max-h-96 overflow-y-auto">
              {a.log.map((l, i) => <li key={i}><span className="text-xs" style={muted}>{new Date(l.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}{l.who ? ` · ${l.who}` : ""}</span><br /><span className="text-white">{l.text}</span></li>)}
            </ul>
          </Panel>
        </div>

        <div className="space-y-4 min-w-0">
          {a.status === "active" || a.status === "hired" ? <OfferPanel applicantId={a.id} onChange={reload} /> : null}
          <InterviewPanel a={a} busy={busy} meId={meId} act={act} />
          <ScorePanel key={`${a.stage}-${a.myStageScored}`} a={a} busy={busy} act={async b => !!(await act(b))} />

          <Panel title="Hiring team" note={a.job.team.length ? a.job.team.map(t => t.name).join(", ") : "No hiring team yet. Add one from the board's Hiring team button."}>
            <div className="flex gap-2">
              <input aria-label="Message the hiring team" placeholder="Message the hiring team…" className={field} style={fieldStyle} value={team} maxLength={1000} onChange={e => setTeam(e.target.value)} />
              <Btn disabled={busy || !team.trim()} onClick={async () => { if (await act({ action: "team", text: team })) setTeam(""); }}>Send</Btn>
            </div>
          </Panel>

          <Panel title="Tasks">
            <ul className="m-0 p-0 list-none text-sm space-y-1 mb-2">
              {a.tasks.map(t => (
                <li key={t.id} className="flex items-center gap-2">
                  <input type="checkbox" aria-label={`Done: ${t.title}`} checked={t.done} onChange={e => act({ action: "task_update", taskId: t.id, done: e.target.checked })} />
                  <span className={t.done ? "line-through" : "text-white"} style={t.done ? muted : undefined}>{t.title}</span>
                  <span className="text-xs" style={muted}>{[t.assignee, t.dueAt ? `by ${shortDay(t.dueAt)}` : ""].filter(Boolean).join(" · ")}</span>
                  <button type="button" aria-label={`Delete ${t.title}`} className="ml-auto bg-transparent border-0" style={{ color: "#FFB4A8" }} onClick={() => act({ action: "task_update", taskId: t.id, delete: true })}>×</button>
                </li>
              ))}
            </ul>
            <div className="grid gap-1.5 sm:grid-cols-[1fr_130px_140px_auto]">
              <input aria-label="New task" placeholder="e.g. Chase references" className={field} style={fieldStyle} value={task.title} maxLength={200} onChange={e => setTask({ ...task, title: e.target.value })} />
              <input type="date" aria-label="Due" className={field} style={fieldStyle} value={task.dueAt} onChange={e => setTask({ ...task, dueAt: e.target.value })} />
              <select aria-label="Who" className={field} style={fieldStyle} value={task.assigneeId} onChange={e => setTask({ ...task, assigneeId: e.target.value })}><option value="">Anyone</option>{a.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
              <Btn disabled={busy || !task.title.trim()} onClick={async () => { if (await act({ action: "task", ...task })) setTask({ title: "", dueAt: "", assigneeId: "" }); }}>Add</Btn>
            </div>
          </Panel>

          <Panel title="Comments" note="Staff only: never sent to them.">
            <div className="flex gap-2 mb-2">
              <textarea aria-label="Comment" className={field} style={{ ...fieldStyle, minHeight: 60 }} value={comment} maxLength={4000} onChange={e => setComment(e.target.value)} />
              <Btn disabled={busy || !comment.trim()} onClick={async () => { if (await act({ action: "comment", text: comment })) setComment(""); }}>Add</Btn>
            </div>
            <ul className="m-0 p-0 list-none text-sm space-y-2">
              {a.comments.map(c => (
                <li key={c.id}>
                  <span className="text-xs" style={muted}>{c.who} · {new Date(c.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  {c.mine && <button type="button" className="ml-2 text-xs bg-transparent border-0" style={{ color: "#FFB4A8" }} onClick={async () => { if (await confirmDialog("Delete your comment?", { confirmLabel: "Delete", danger: true })) act({ action: "delete_comment", commentId: c.id }); }}>Delete</button>}
                  <p className="m-0 text-white whitespace-pre-wrap">{c.text}</p>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
