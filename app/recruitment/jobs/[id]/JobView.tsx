"use client";

// One recruitment job (build plan stage 1, board 2, 10 Dec 2026). A job is written as a draft, sent
// to the company's named approvers, and only once approved can it go Internal (staff see and refer)
// or Published (careers pages and job boards). While it waits, it's locked so the approver sees what
// they approve; withdraw it to change it.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { VISIBILITY, VISIBILITY_LABEL, VISIBILITY_MEANS, stageLabel, type Visibility } from "@/lib/recruitmentCore";
import type { RecJobFormData, RecJobFull } from "@/lib/recruitment";
import JobForm, { draftFrom, jobBody } from "../JobForm";
import ApplyFormPanel from "./ApplyFormPanel";
import { sourceLabelShort } from "../../recUi";
import { Badge, Btn, BtnLink, Panel, day, field, fieldStyle, muted } from "../../recUi";

export default function JobView({ job: j, form }: { job: RecJobFull; form: RecJobFormData }) {
  const router = useRouter();
  const [f, setF] = useState(() => draftFrom(j));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [postAs, setPostAs] = useState<Visibility>("published");
  const [copied, setCopied] = useState(false);
  // Preview (19 Dec 2026): the job on the real careers page, whatever its state, from a private link
  const copyPreview = async () => {
    try { await navigator.clipboard.writeText(j.previewUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { await alertDialog(`Copy this link: ${j.previewUrl}`); }
  };
  const dirty = JSON.stringify(jobBody(f)) !== JSON.stringify(jobBody(draftFrom(j)));
  const locked = j.approval === "pending" || j.status !== "open";

  const call = async (url: string, method: string, body?: unknown) => {
    setBusy(true);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work."); return false; }
    router.refresh();
    return true;
  };
  const save = () => call(`/api/recruitment/jobs/${j.id}`, "PUT", jobBody(f));
  const approval = async (action: string, extra: Record<string, unknown> = {}) => {
    if (dirty && action === "ask" && !(await save())) return;
    if (await call(`/api/recruitment/jobs/${j.id}/approval`, "POST", { action, ...extra })) setNote("");
  };
  const setVisibility = (v: Visibility) => call(`/api/recruitment/jobs/${j.id}`, "PUT", { visibility: v });
  const setStatus = async (s: string) => {
    if (s !== "open" && !(await confirmDialog(s === "filled" ? "Mark this job filled? It comes off the careers pages." : "Close this job? It comes off the careers pages.", { confirmLabel: s === "filled" ? "Mark filled" : "Close job" }))) return;
    call(`/api/recruitment/jobs/${j.id}`, "PUT", { status: s });
  };
  const remove = async () => {
    if (!(await confirmDialog("Delete this job? This can't be undone.", { confirmLabel: "Delete", danger: true }))) return;
    if (await call(`/api/recruitment/jobs/${j.id}`, "DELETE")) router.push("/recruitment/jobs");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white m-0">{j.title}</h2>
          <p className="text-sm m-0 mt-1 flex flex-wrap items-center gap-2" style={muted}>{j.company} <Badge tone={j.state.tone}>{j.state.label}</Badge></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={j.previewUrl} target="_blank" rel="noreferrer" title={dirty ? "Save your changes first to see them in the preview" : undefined}
            className="inline-block text-sm font-bold px-3 py-1.5 no-underline" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>Preview on the careers page ↗</a>
          <Btn onClick={copyPreview}>{copied ? "Link copied" : "Copy preview link"}</Btn>
          {!locked && <Btn kind="primary" onClick={save} disabled={busy || !dirty}>{busy ? "Saving…" : dirty ? "Save changes" : "Saved"}</Btn>}
        </div>
      </div>
      <p className="text-xs m-0 -mt-3" style={muted}>The preview shows the job exactly as it will look on the {j.code === "TWS" ? "TWS" : "Production Solutions Group"} careers page, even as a draft. Only people with the link can see it, it isn&apos;t listed anywhere, and it can&apos;t take applications.{dirty ? " Save your changes to see them in it." : ""}</p>

      <Panel title="Approval" note={j.approvers.length ? `Approvers for ${j.company}: ${j.approvers.join(", ")}. Any one of them can approve.` : `No approvers named for ${j.company} yet, so an admin approves. Name them in Templates and approvers.`}>
        {j.approval === "none" || j.approval === "sent_back" ? (
          <div className="space-y-2">
            {j.approval === "sent_back" && <p className="text-sm m-0" style={{ color: "#FFB4A8" }}>Sent back by {j.decidedBy ?? "an approver"}{j.decidedAt ? ` on ${day(j.decidedAt)}` : ""}: {j.approvalNote}</p>}
            {j.status !== "open" ? <p className="text-sm m-0" style={muted}>Reopen the job to send it for approval.</p>
              : j.missing.length ? <p className="text-sm m-0" style={muted}>Before it can go for approval, add {j.missing.join(", ")}.</p>
              : <p className="text-sm m-0" style={muted}>A director approves every new job before it&apos;s posted.</p>}
            <Btn kind="primary" onClick={() => approval("ask")} disabled={busy || j.status !== "open" || j.missing.length > 0}>Send for approval</Btn>
          </div>
        ) : j.approval === "pending" ? (
          <div className="space-y-3">
            <p className="text-sm m-0 text-white">Asked by {j.askedBy ?? "someone"}{j.askedAt ? ` on ${day(j.askedAt)}` : ""}. Budgeted role: {f.budgeted === "yes" ? "yes" : f.budgeted === "no" ? "no, a new cost" : "not said"}.</p>
            {j.canApprove ? (
              <>
                <label className="block text-xs" style={muted}>Note (needed to send it back)<textarea className={`${field} mt-1`} style={fieldStyle} rows={2} value={note} maxLength={1000} onChange={e => setNote(e.target.value)} /></label>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label="Post as" className="text-sm rounded px-2 py-1.5 border" style={fieldStyle} value={postAs} onChange={e => setPostAs(e.target.value as Visibility)}>
                    <option value="published">Publish it (careers pages)</option><option value="internal">Post inside the Hub only</option><option value="draft">Approve, keep as a draft</option>
                  </select>
                  <Btn kind="primary" onClick={() => approval("approve", { postAs, note: note || null })} disabled={busy}>Approve</Btn>
                  <Btn onClick={() => note.trim() ? approval("send_back", { note }) : alertDialog("Say what needs changing in the note.")} disabled={busy}>Send back</Btn>
                </div>
              </>
            ) : <p className="text-sm m-0" style={muted}>Waiting for {j.approvers.length ? j.approvers.join(" or ") : "an admin"}. It&apos;s locked while it waits.</p>}
            <Btn onClick={() => approval("withdraw")} disabled={busy}>Withdraw to change it</Btn>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm m-0 text-white">Approved by {j.decidedBy ?? "an approver"}{j.decidedAt ? ` on ${day(j.decidedAt)}` : ""}{j.approvalNote ? `: ${j.approvalNote}` : ""}.</p>
            {j.status === "open" && <Btn onClick={async () => { if (await confirmDialog("Take it back to draft? It comes off the careers pages and needs approving again.", { confirmLabel: "Back to draft" })) approval("withdraw"); }} disabled={busy}>Back to draft</Btn>}
          </div>
        )}
      </Panel>

      <Panel title="Who can see it" note={j.approval === "approved" ? "Published jobs show on the careers pages (from stage 2) and job boards." : "Internal and Published open once the job is approved."}>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Visibility">
          {VISIBILITY.map(v => {
            const on = j.visibility === v, can = j.status === "open" && (v === "draft" || j.approval === "approved");
            return (
              <button key={v} type="button" role="radio" aria-checked={on} disabled={busy || !can || on} onClick={() => setVisibility(v)}
                className="text-left rounded border px-3 py-2 disabled:cursor-default" style={{ borderColor: on ? "#C9D2F0" : "var(--psg-card-border)", background: on ? "rgba(201,210,240,0.12)" : "transparent", opacity: can || on ? 1 : 0.5 }}>
                <div className="text-sm font-bold text-white">{VISIBILITY_LABEL[v]}</div>
                <div className="text-xs" style={muted}>{VISIBILITY_MEANS[v]}</div>
              </button>
            );
          })}
        </div>
      </Panel>

      <Panel title={`Applicants (${j.applicants.length})`} actions={<BtnLink kind="primary" href={`/recruitment/jobs/${j.id}/board`}>Applicants board</BtnLink>} note={j.state.label === "Live" ? `Taking applications on the ${j.code === "TWS" ? "TWS and Production Solutions Group careers pages" : "Production Solutions Group careers page"}.` : "Applications come in once the job is approved and published."}>
        {j.applicants.length ? (
          <ul className="m-0 p-0 list-none text-sm">
            {j.applicants.map(a => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
                <div><span className="text-white font-semibold">{a.name}</span> <span style={muted}>· {stageLabel(a.stage)}{a.status === "disqualified" ? " (disqualified)" : ""} · {a.email} · {sourceLabelShort(a.source)} · {day(a.at)}{a.consent === "any" ? " · talent pool" : ""}</span></div>
                <div className="flex flex-wrap gap-2">{a.files.map(fl => <a key={fl.id} href={`/api/recruitment/files/${fl.id}`} target="_blank" rel="noreferrer" className="text-xs font-bold no-underline" style={{ color: "#C9D2F0" }}>{fl.kind === "cv" ? "CV" : "Work"}: {fl.name}</a>)}</div>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm m-0" style={muted}>None yet.</p>}
      </Panel>

      <JobForm form={form} value={f} onChange={setF} locked={locked} lockCompany={j.approval === "approved"} />
      <ApplyFormPanel key={JSON.stringify(j.applyForm)} value={j.applyForm} locked={locked} busy={busy} onSave={af => call(`/api/recruitment/jobs/${j.id}`, "PUT", { applyForm: af })} />
      {!locked && dirty && <div className="flex justify-end"><Btn kind="primary" onClick={save} disabled={busy}>Save changes</Btn></div>}

      <Panel title="The job's state">
        <div className="flex flex-wrap gap-2">
          {j.status === "open" ? <>
            <Btn onClick={() => setStatus("filled")} disabled={busy}>Mark filled</Btn>
            <Btn onClick={() => setStatus("closed")} disabled={busy}>Close job</Btn>
          </> : <Btn onClick={() => setStatus("open")} disabled={busy}>Reopen</Btn>}
          {(j.approval !== "approved" || j.status !== "open") && <Btn onClick={remove} disabled={busy}>Delete job</Btn>}
        </div>
        <p className="text-xs m-0 mt-2" style={muted}>Careers page address: /{j.code === "TWS" ? "jobs" : "careers"}/{j.slug}</p>
      </Panel>

      <Panel title="Log">
        <ul className="m-0 p-0 list-none text-sm space-y-1">
          {j.events.map((e, i) => <li key={i}><span style={muted}>{day(e.at)} · {e.who ?? "Hub"}:</span> <span className="text-white">{e.text}</span></li>)}
        </ul>
      </Panel>
    </div>
  );
}
