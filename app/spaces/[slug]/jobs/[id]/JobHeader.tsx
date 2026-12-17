// Page header for a space build: breadcrumbs, title, actions, and the stage band (each stage links
// to its own page, where it's started and marked complete; several can be under way at once).
import Link from "next/link";
import { useState } from "react";
import SearchSelect from "@/components/SearchSelect";
import { addClient } from "@/components/QuickAdd";
import type { SpaceTheme } from "@/lib/spaces";
import type { JobDetail } from "@/app/jobs/[id]/JobView";
import { BUILD_STAGES, stageIndex, type BuildStage } from "@/lib/buildStages";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { StageRow } from "@/lib/jobStages";
import { jobTypeLabel } from "@/lib/quotes";
import type { JobContactRow } from "@/components/BuildDesign";
import type { Blocker } from "@/components/DrawingRegister";
import ProjectLogo from "./ProjectLogo";
import { muted, link, btnSolid, btnLine, pageHeader, stageTone, dayChip } from "@/lib/twsUi";

export default function JobHeader({ space, base, job, setJob, blockers, initialContacts, stages, current, people, recap }: {
  space: SpaceTheme; base: string; job: JobDetail; setJob: (j: JobDetail) => void; blockers: Blocker[]; initialContacts: JobContactRow[]; people: { id: number; name: string }[];
  /** The build's stages (several can be under way at once); each links to its own page */
  stages: StageRow[]; current?: BuildStage; recap?: boolean;
}) {
  const jobBase = `${base}/jobs/${job.id}`;
  const pmId = (job as JobDetail & { pmUserId?: number | null }).pmUserId ?? null;
  // The build's project manager: answers questions, signs off the scenic finish, gets its to-dos
  async function setPm(v: string) {
    const res = await fetch(`/api/jobs/${job.id}/build`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pmUserId: v || null }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return alertDialog(d.error ?? "That didn't save");
    if (d.job) setJob(d.job);
  }
  // Change the build's client, and its collection / delivery date, from the header (16 Dec 2026, Toby)
  const [clients, setClients] = useState<{ id: number; name: string }[] | null>(null);
  const [pickClient, setPickClient] = useState(false);
  async function patch(body: Record<string, unknown>) {
    const res = await fetch(`/api/jobs/${job.id}/build`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { await alertDialog(d.error ?? "That didn't save"); return false; }
    if (d.job) setJob(d.job);
    return true;
  }
  async function openClients() {
    setPickClient(true);
    if (!clients) {
      const list = await fetch("/api/clients").then(r => (r.ok ? r.json() : [])).catch(() => []);
      setClients(Array.isArray(list) ? list.map((c: { id: number; name: string }) => ({ id: c.id, name: c.name })) : []);
    }
  }
  // Close the whole job once Delivery is complete, or reopen it (17 Dec 2026, Rich)
  const delivered = stages.some(s => s.stage === "delivery" && s.status === "done");
  async function setComplete(done: boolean) {
    const ask = done ? `Mark ${job.title} as complete? It comes off the build board and shows under Complete in Build jobs.` : `Reopen ${job.title}? It goes back on the build board.`;
    if (await confirmDialog(ask, { confirmLabel: done ? "Mark job complete" : "Reopen job" })) await patch({ complete: done });
  }
  const outLabel = job.deliveryMethod === "delivery" ? "Delivery" : "Collection";
  const notBuilding = !stages.some(s => s.status !== "todo" && stageIndex(s.stage) >= stageIndex("build"));

  return (
    <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-4">
      <div className="text-[13px]" style={muted}>
        <Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › <Link href={`${base}/jobs`} style={{ color: "var(--tws-accent-ink)" }}>Build jobs</Link> › {job.number}
      </div>
      <div className="flex flex-wrap justify-between items-start gap-4">
        <div className="flex flex-col gap-1.5 min-w-0">
          <h1 className="break-words" style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>{job.title}</h1>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm" style={muted}>
            {job.forProduction && <span>Production: <Link href={`/productions/${job.forProduction.id}`} style={link}>{job.forProduction.name}</Link></span>}
            {pickClient ? (
              <span className="flex items-center gap-1.5">Client
                <SearchSelect ariaLabel="Client" className="text-sm px-1.5 py-0.5" style={{ border: "1px solid var(--tws-line)", background: "var(--tws-field, #fff)", color: "var(--tws-ink)", minWidth: 200 }}
                  listStyle={{ background: "var(--tws-field, #fff)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" }}
                  value={String(job.client?.id ?? "")} placeholder={clients ? "Type a client's name" : "Loading…"} noneLabel="No client"
                  options={(clients ?? []).map(c => ({ value: String(c.id), label: c.name }))}
                  onChange={async v => { if (await patch({ clientId: v || null })) setPickClient(false); }}
                  addLabel="new client" onAdd={async t => { const c = await addClient(t); if (!c) return; setClients(l => [...(l ?? []), { id: c.id, name: c.name }]); if (await patch({ clientId: c.id })) setPickClient(false); }} />
                <button type="button" onClick={() => setPickClient(false)} style={link}>Cancel</button>
              </span>
            ) : (
              <span>Client: {job.client?.name ?? "none"} <button type="button" onClick={openClients} style={link}>change</button></span>
            )}
            <label className="flex items-center gap-1.5">{outLabel}
              <input type="date" aria-label={`${outLabel} date`} value={job.endDate ? job.endDate.slice(0, 10) : ""} onChange={e => patch({ dueOut: e.target.value })}
                className="text-sm px-1.5 py-0.5" style={{ border: "1px solid var(--tws-line)", background: "var(--tws-field, #fff)", color: "var(--tws-ink)" }} /></label>
            {initialContacts.filter(c => c.role === "designer").map(c => <span key={c.id}>Designer: {c.name}</span>)}
            <span>{jobTypeLabel(job.jobType)}</span>
            <label className="flex items-center gap-1.5">Project manager
              <select aria-label="Project manager" value={pmId ?? ""} onChange={e => setPm(e.target.value)} className="text-sm px-1.5 py-0.5" style={{ border: "1px solid var(--tws-line)", background: "var(--tws-field, #fff)", color: "var(--tws-ink)" }}>
                <option value="">Workshop managers</option>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></label>
            {job.status !== "active" && <strong style={{ color: "var(--tws-warn-ink)" }}>{job.status === "complete" ? "Complete" : "Cancelled"}</strong>}
          </div>
        </div>
        <div className="flex gap-x-6 gap-y-3 flex-wrap items-start">
        <ProjectLogo jobId={job.id} />
        <div className="flex gap-3 flex-wrap">
          {job.status === "active" && delivered && <button type="button" onClick={() => setComplete(true)} style={btnSolid}>✓ Mark job complete</button>}
          {job.status === "complete" && <button type="button" onClick={() => setComplete(false)} style={btnLine}>Reopen job</button>}
          <a href="#log-days" style={btnLine}>Log days</a>
          <Link href={`${base}/materials?new=1&job=${job.id}`} style={btnLine}>Raise PO</Link>
          <Link href={`${base}/planner`} style={btnSolid}>Open in planner</Link>
        </div>
        </div>
      </div>
      <ol aria-label="Build stages" className="grid gap-1 text-[13px] font-bold grid-cols-2 sm:grid-cols-4 lg:grid-cols-6" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {(stages.length ? stages : BUILD_STAGES.map(s => ({ stage: s.key, label: s.label, status: "todo" as const }))).map((s, i) => {
          const state = s.status === "done" ? "done" : s.status === "open" ? "now" : "todo";
          const here = s.stage === current;
          const text = `${state === "done" ? "✓ " : ""}${i + 1} · ${s.label}${state === "now" ? " · now" : ""}${s.stage === "delivery" && job.endDate ? ` · ${dayChip(job.endDate).toLowerCase()}` : ""}`;
          return (
            <li key={s.stage}>
              <Link href={`${jobBase}/stage/${s.stage}`} aria-current={here ? "page" : undefined} title={state === "now" ? "Under way" : state === "done" ? "Complete" : "Not started"}
                className="block w-full text-left px-3 py-2.5" style={{ ...stageTone(state), textDecoration: "none", outline: here ? "3px solid var(--tws-accent)" : undefined, outlineOffset: -3 }}>
                {text}
              </Link>
            </li>
          );
        })}
        <li>
          <Link href={`${jobBase}/recap`} aria-current={recap ? "page" : undefined} title="Problems, what worked well and lessons from this build"
            className="block w-full text-left px-3 py-2.5" style={{ border: "1px dashed var(--tws-char)", color: "var(--tws-ink)", textDecoration: "none", outline: recap ? "3px solid var(--tws-accent)" : undefined, outlineOffset: -3 }}>
            Recap
          </Link>
        </li>
      </ol>
      {blockers.length > 0 && notBuilding && (
        <p className="text-[13px]" style={{ margin: 0, color: "var(--tws-warn-ink)" }}>⚠ {blockers.length} drawing{blockers.length === 1 ? "" : "s"} still to be signed off before Build can start.</p>
      )}
    </header>
  );
}
