"use client";

// The applicants board (build plan stage 3, board 3, 10 Dec 2026): a column per stage switched on for
// the job, in Sage's order. Drag a card to move it (drag a ticked card to move all ticked ones), or
// tick cards to move, email or disqualify them together. Disqualified people fold away under their
// stage; drag one back to bring them back. Every move is logged.
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import type { RecBoard } from "@/lib/recruitmentBoard";
import { Btn, BtnLink, card, fieldStyle, muted, plural, shortDay, sourceLabelShort } from "../../../recUi";
import { EmailDialog, DisqualifyDialog, AddApplicantDialog, StagesDialog, ApplicantPanel, SetupDialog } from "./BoardDialogs";

type A = RecBoard["applicants"][number];
const ago = (d: string, now: number) => {
  const days = Math.floor((now - new Date(d).getTime()) / 86400e3);
  return days <= 0 ? "today" : days === 1 ? "1 day" : `${days} days`;
};

export default function BoardView({ initial }: { initial: RecBoard }) {
  const [b, setB] = useState(initial);
  // When the page opened, for "3 days" and "Not looked at"
  const [now] = useState(() => Date.now());
  const [picked, setPicked] = useState<number[]>([]);
  const [dragging, setDragging] = useState<number[] | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [openDq, setOpenDq] = useState<string[]>([]);
  const [dialog, setDialog] = useState<null | "email" | "disqualify" | "add" | "stages" | "setup">(null);
  const [panel, setPanel] = useState<A | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const [busy, setBusy] = useState(false);
  const j = b.job;
  const stages = b.stages.filter(s => s.on);
  const active = b.applicants.filter(a => a.status !== "disqualified");
  const dq = b.applicants.filter(a => a.status === "disqualified");

  const reload = async () => {
    const r = await fetch(`/api/recruitment/jobs/${j.id}/board`, { cache: "no-store" });
    if (r.ok) setB(await r.json());
  };
  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    const r = await fetch(`/api/recruitment/jobs/${j.id}/applicants`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work."); return null; }
    await reload();
    return d;
  };
  const move = async (ids: number[], to: string) => {
    if (await act({ action: "move", ids, to })) setPicked([]);
  };
  const toggle = (id: number) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const pickedApps = b.applicants.filter(a => picked.includes(a.id));

  const cardOf = (a: A) => (
    <li
      key={a.id}
      draggable
      onDragStart={e => { const ids = picked.includes(a.id) ? picked : [a.id]; setDragging(ids); e.dataTransfer.setData("text/plain", ids.join(",")); e.dataTransfer.effectAllowed = "move"; }}
      onDragEnd={() => { setDragging(null); setOver(null); }}
      className="rounded-lg border px-2.5 py-2 text-sm cursor-grab"
      style={{ ...card, ...(picked.includes(a.id) ? { borderColor: "#C9D2F0" } : {}), ...(a.status === "disqualified" ? { opacity: 0.7 } : {}), ...(dragging?.includes(a.id) ? { opacity: 0.4 } : {}) }}>
      <div className="flex items-start gap-2">
        <input type="checkbox" aria-label={`Tick ${a.name}`} checked={picked.includes(a.id)} onChange={() => toggle(a.id)} className="mt-1" />
        <button type="button" className="text-left min-w-0 flex-1 bg-transparent border-0 p-0" onClick={() => setPanel(a)}>
          <span className="block text-white font-semibold truncate">{a.name}</span>
          <span className="block text-xs truncate" style={muted}>{sourceLabelShort(a.source)} · {ago(a.at, now)}</span>
          {a.status === "disqualified" && a.reason && <span className="block text-xs mt-0.5" style={{ color: "#FFB4A8" }}>{a.reason}</span>}
          {a.stage === "new" && a.status === "active" && now - new Date(a.at).getTime() > 3 * 86400e3 && <span className="block text-xs mt-0.5" style={{ color: "#F2C46B" }}>Not looked at</span>}
        </button>
      </div>
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white m-0">{j.title}</h2>
          <p className="text-sm m-0 mt-1" style={muted}>
            {j.company} · {plural(active.length, "applicant")}{dq.length ? `, ${dq.length} disqualified` : ""} · {plural(j.numberToHire, "to hire", "to hire")}{j.closingDate ? ` · closes ${shortDay(j.closingDate)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn kind="primary" onClick={() => setDialog("add")}>Add applicant</Btn>
          <Btn onClick={() => setDialog("stages")}>Stages for this job</Btn>
          <Btn onClick={() => setDialog("setup")}>Hiring team and stage actions</Btn>
          <BtnLink href={`/recruitment/applicants?job=${j.id}`}>List</BtnLink>
          <BtnLink href={`/recruitment/jobs/${j.id}`}>Job details</BtnLink>
        </div>
      </div>

      {picked.length > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2" style={{ ...card, borderColor: "#C9D2F0" }} role="toolbar" aria-label="Ticked applicants">
          <span className="text-sm text-white font-semibold">{plural(picked.length, "ticked", "ticked")}</span>
          <select aria-label="Move ticked to" className="text-sm rounded px-2 py-1 border" style={fieldStyle} value={moveTo} onChange={e => setMoveTo(e.target.value)}>
            <option value="">Move to…</option>
            {stages.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <Btn onClick={() => moveTo && move(picked, moveTo)} disabled={busy || !moveTo}>Move</Btn>
          <Btn onClick={() => setDialog("email")} disabled={busy}>Email</Btn>
          <Btn onClick={() => setDialog("disqualify")} disabled={busy || !pickedApps.some(a => a.status !== "disqualified")}>Disqualify</Btn>
          <button type="button" className="text-sm ml-auto bg-transparent border-0" style={muted} onClick={() => setPicked([])}>Clear</button>
        </div>
      )}

      <div className="overflow-x-auto pb-2">
        <div className="flex gap-3 items-start" style={{ minWidth: stages.length * 220 }}>
          {stages.map(s => {
            const here = active.filter(a => a.stage === s.key);
            const gone = dq.filter(a => a.stage === s.key);
            const showDq = openDq.includes(s.key);
            return (
              <section key={s.key} aria-label={`${s.label}: ${here.length}`}
                onDragOver={e => { if (dragging) { e.preventDefault(); setOver(s.key); } }}
                onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
                onDrop={e => { e.preventDefault(); const ids = dragging ?? []; setDragging(null); setOver(null); if (ids.length) move(ids, s.key); }}
                className="w-[210px] shrink-0 rounded-xl border p-2 space-y-2"
                style={{ ...card, ...(over === s.key ? { borderColor: "#C9D2F0", backgroundColor: "rgba(201,210,240,0.08)" } : {}) }}>
                <h3 className="text-xs font-bold uppercase tracking-wider m-0 px-1 flex justify-between" style={{ color: "#C9D2F0" }}>{s.label}<span className="tabular-nums">{here.length}</span></h3>
                <ul className="m-0 p-0 list-none space-y-2">{here.map(a => cardOf(a))}</ul>
                {!here.length && <p className="text-xs m-0 px-1" style={muted}>Drop here</p>}
                {gone.length > 0 && (
                  <div>
                    <button type="button" className="text-xs bg-transparent border-0 p-1" style={muted} aria-expanded={showDq} onClick={() => setOpenDq(o => (showDq ? o.filter(x => x !== s.key) : [...o, s.key]))}>
                      {showDq ? "▾" : "▸"} {gone.length} disqualified
                    </button>
                    {showDq && <ul className="m-0 p-0 list-none space-y-2">{gone.map(a => cardOf(a))}</ul>}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
      <p className="text-xs m-0" style={muted}>
        Drag a card to move it, or tick several and use Move. Disqualify asks for a reason and the email to send. Hiring team and stage actions sets what happens when someone reaches each stage. {b.stages.filter(s => !s.on).map(s => s.label).join(", ") ? `Switched off for this job: ${b.stages.filter(s => !s.on).map(s => s.label).join(", ")}.` : ""}
      </p>

      {dialog === "email" && <EmailDialog people={pickedApps} templates={b.templates.filter(t => t.kind === "general")} busy={busy} onClose={() => setDialog(null)} onSend={async p => { if (await act({ action: "email", ids: picked, ...p })) { setDialog(null); setPicked([]); } }} />}
      {dialog === "disqualify" && <DisqualifyDialog people={pickedApps.filter(a => a.status !== "disqualified")} reasons={b.reasons as unknown as string[]} templates={b.templates.filter(t => t.kind === "disqualify")} busy={busy} onClose={() => setDialog(null)} onSend={async p => { if (await act({ action: "disqualify", ids: picked, ...p })) { setDialog(null); setPicked([]); } }} />}
      {dialog === "add" && <AddApplicantDialog jobId={j.id} onClose={() => setDialog(null)} onAdded={async () => { setDialog(null); await reload(); }} />}
      {dialog === "stages" && <StagesDialog jobId={j.id} stages={b.stages} inUse={new Set(active.map(a => a.stage))} onClose={() => setDialog(null)} onSaved={async () => { setDialog(null); await reload(); }} />}
      {dialog === "setup" && <SetupDialog jobId={j.id} onClose={() => setDialog(null)} />}
      {panel && <ApplicantPanel a={panel} stages={stages} onClose={() => setPanel(null)} onMove={async to => { await move([panel.id], to); setPanel(null); }} />}
    </div>
  );
}
