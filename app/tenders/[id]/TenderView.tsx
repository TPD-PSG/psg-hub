"use client";

// One tender (build brief, stage 1): Overview (details, stage, bid team, bid-writing time) and
// Go / no-go (six checks; Go sets up the bid, No-go asks for a reason kept for reporting).
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import {
  CHECKS, OUTCOME_LABEL, SCORES, SOURCES, TENDER_STAGES, closeLabel, shortMoney, timeTotals, type Checks, type CheckKey, type Score,
} from "@/lib/tendersCore";
import BidDocuments from "./BidDocuments";
import BidQuestions from "./BidQuestions";
import BidForms, { type FormsData } from "./BidForms";
import BidProposal, { type ProposalData } from "./BidProposal";
import BidResult, { type ResultData } from "./BidResult";
import type { BidData } from "./bidTypes";
import { BID_ACCENT, Countdown, Field, TenderForm, formBody, inp, toLocalInput, type Person } from "../tenderUi";

export type TenderDetail = {
  id: number; title: string; buyer: string | null; source: string; noticeUrl: string | null; portal: string | null; portalRef: string | null;
  value: number | null; framework: boolean; closesAt: string | null; clarifyBy: string | null; contractStart: string | null; contractEnd: string | null;
  cpv: string | null; venue: string | null; summary: string | null; awardCriteria: string | null; stage: string; leadId: number | null; lead: Person | null;
  members: { user: Person }[]; checks: Checks; decision: string | null; decisionReason: string | null; decidedBy: { id: number; name: string } | null;
  decidedAt: string | null; outcome: string | null; resultAt: string | null; notes: string | null; createdBy: { id: number; name: string } | null;
  time: { id: number; date: string; hours: number; note: string | null; user: { id: number; name: string }; dayRate: number | null; mine: boolean }[];
  canDecide: boolean; canDelete: boolean; full: boolean;
};

const SECTIONS = [{ key: "overview", label: "Overview" }, { key: "gonogo", label: "Go / no-go" }, { key: "documents", label: "Documents" }, { key: "questions", label: "Questions" }, { key: "forms", label: "Forms" }, { key: "proposal", label: "Proposal" }, { key: "result", label: "Result" }] as const;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "—");
const money = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

async function send(url: string, method: string, body?: unknown): Promise<{ ok: true; data: TenderDetail } | { ok: false; error: string }> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, data: d } : { ok: false, error: d.error ?? "Couldn't save that" };
}

export default function TenderView({ initial, staff, section, bid, forms, proposal, result }: { initial: TenderDetail; staff: { id: number; name: string }[]; section: "overview" | "gonogo" | "documents" | "questions" | "forms" | "proposal" | "result"; bid?: BidData | null; forms?: FormsData | null; proposal?: ProposalData | null; result?: ResultData | null }) {
  const router = useRouter();
  const [t, setT] = useState(initial);
  const [editing, setEditing] = useState(false);
  const save = async (url: string, method: string, body?: unknown) => {
    const r = await send(url, method, body);
    if (r.ok) setT(r.data); else await alertDialog(r.error);
    return r.ok;
  };
  const patch = (body: Record<string, unknown>) => save(`/api/tenders/${t.id}`, "PATCH", body);

  async function remove() {
    if (!await confirmDialog(`Delete "${t.title}" and its go / no-go and time log? This can't be undone.`, { confirmLabel: "Delete", danger: true })) return;
    const res = await fetch(`/api/tenders/${t.id}`, { method: "DELETE" });
    if (!res.ok) return alertDialog((await res.json().catch(() => ({}))).error ?? "Couldn't delete it");
    router.push("/tenders");
  }

  const team = [t.lead, ...t.members.map(m => m.user)].filter((p, i, a): p is Person => !!p && a.findIndex(x => x?.id === p.id) === i);

  return (
    <div className="flex flex-col gap-5">
      {/* Phones and the classic look: the bid's sections as tabs (the new look's menu shows them on desktop) */}
      <style>{`:root[data-new-look] .tender-tabs { display: none; } @media (max-width: 899px) { :root[data-new-look] .tender-tabs { display: flex; } }`}</style>
      <nav aria-label="Tender sections" className="tender-tabs flex flex-wrap items-center gap-2">
        <Link href="/tenders" className="text-sm nl-focus" style={{ color: "var(--nl-text-muted)" }}>← Tenders pipeline</Link>
        <span className="nl-seg ml-auto" style={{ maxWidth: "100%", overflowX: "auto" }}>
          {SECTIONS.map(s => <Link key={s.key} href={`/tenders/${t.id}?section=${s.key}`} aria-current={section === s.key ? "page" : undefined} className="nl-focus"
            ref={el => { if (el && section === s.key) el.parentElement?.scrollTo({ left: el.offsetLeft - 8 }); }}
            style={{ minHeight: 36, padding: "0 14px", display: "inline-flex", alignItems: "center", whiteSpace: "nowrap", flexShrink: 0, fontSize: 13, fontWeight: 600, textDecoration: "none", background: section === s.key ? "var(--nl-accent)" : "transparent", color: section === s.key ? "var(--nl-accent-ink)" : "var(--nl-text-muted)" }}>{s.label}</Link>)}
        </span>
      </nav>

      <header className="flex flex-wrap items-start gap-4">
        <div className="flex flex-col gap-2 min-w-0">
          <span className="text-xs" style={{ color: "var(--nl-text-muted)" }}>{[t.buyer, t.portal, t.portalRef ? `ref ${t.portalRef}` : null].filter(Boolean).join(" · ") || "Tender"}</span>
          <h1 className="m-0" style={{ fontSize: 26, lineHeight: "32px", fontWeight: 800 }}>{t.title}</h1>
          <div className="flex flex-wrap gap-1.5">
            {t.stage === "result"
              ? <Chip tone={t.outcome === "won" ? "good" : undefined}>{OUTCOME_LABEL[t.outcome ?? ""] ?? "Result"}</Chip>
              : <span className="nl-chip" style={{ background: "var(--nl-warn-bg)", color: BID_ACCENT, borderColor: "var(--nl-warn-border)" }}>{t.closesAt ? `Closes ${closeLabel(t.closesAt)}` : "No closing date"}</span>}
            {t.stage !== "result" && <Countdown closesAt={t.closesAt} />}
            {t.value != null && <Chip>{shortMoney(t.value)}{t.framework ? " framework" : ""}</Chip>}
            {t.venue && <Chip>{t.venue}</Chip>}
            {t.lead && <Chip>Bid lead: {t.lead.name}</Chip>}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {t.noticeUrl && <a href={t.noticeUrl} target="_blank" rel="noopener noreferrer" className="nl-btn nl-btn-outline">Open the notice</a>}
          <button type="button" className="nl-btn nl-btn-outline" onClick={() => setEditing(true)}>Edit details</button>
          {t.canDelete && <button type="button" className="nl-btn nl-btn-outline" onClick={remove}>Delete</button>}
        </div>
      </header>

      {section === "gonogo" ? <GoNoGo t={t} setT={setT} patch={patch} />
        : section === "documents" && bid ? <BidDocuments t={t} initial={bid} onTender={setT} />
        : section === "questions" && bid ? <BidQuestions t={t} initial={bid} />
        : section === "forms" && forms ? <BidForms t={t} initial={forms} />
        : section === "proposal" && proposal ? <BidProposal t={t} initial={proposal} />
        : section === "result" && result ? <BidResult t={t} initial={result} setOutcome={o => patch({ stage: "result", outcome: o })} />
        : <Overview t={t} team={team} staff={staff} patch={patch} save={save} />}

      {editing && (
        <TenderForm title="Edit tender" staff={staff} full={t.full} onClose={() => setEditing(false)}
          initial={{
            title: t.title, buyer: t.buyer ?? "", source: t.source, noticeUrl: t.noticeUrl ?? "", portal: t.portal ?? "", portalRef: t.portalRef ?? "",
            value: t.value != null ? String(t.value) : "", framework: t.framework, closesAt: toLocalInput(t.closesAt), clarifyBy: toLocalInput(t.clarifyBy),
            contractStart: toLocalInput(t.contractStart, false), contractEnd: toLocalInput(t.contractEnd, false), cpv: t.cpv ?? "", venue: t.venue ?? "",
            awardCriteria: t.awardCriteria ?? "", summary: t.summary ?? "", leadId: t.leadId ? String(t.leadId) : "", memberIds: t.members.map(m => m.user.id),
          }}
          onSave={async f => {
            const r = await send(`/api/tenders/${t.id}`, "PATCH", formBody(f, t.full, false));
            if (!r.ok) return r.error;
            setT(r.data); setEditing(false); router.refresh();
            return null;
          }} />
      )}
    </div>
  );
}

// ── Overview ──────────────────────────────────────────────────────────────────

function Overview({ t, team, staff, patch, save }: {
  t: TenderDetail; team: Person[]; staff: { id: number; name: string }[];
  patch: (b: Record<string, unknown>) => Promise<boolean>; save: (url: string, method: string, body?: unknown) => Promise<boolean>;
}) {
  const [notes, setNotes] = useState(t.notes ?? "");
  const [askResult, setAskResult] = useState(false);
  const rows: [string, React.ReactNode][] = [
    ["Closes", t.closesAt ? closeLabel(t.closesAt) : "—"],
    ["Clarifications close", t.clarifyBy ? closeLabel(t.clarifyBy) : "—"],
    ["Contract", t.contractStart || t.contractEnd ? `${day(t.contractStart)} to ${day(t.contractEnd)}` : "—"],
    ["Value", t.value != null ? `${money(t.value)}${t.framework ? " (framework)" : ""}` : "—"],
    ["Award criteria", t.awardCriteria ?? "—"],
    ["Portal", [t.portal, t.portalRef].filter(Boolean).join(" · ") || "—"],
    ["Found on", SOURCES.find(s => s.key === t.source)?.label ?? t.source],
    ["CPV codes", t.cpv ?? "—"],
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex flex-col gap-4 min-w-0">
        <Panel title="Details">
          <dl className="grid gap-x-4 gap-y-2 m-0" style={{ gridTemplateColumns: "minmax(120px, auto) 1fr" }}>
            {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-sm" style={{ color: "var(--nl-text-muted)" }}>{k}</dt><dd className="m-0 text-sm font-semibold min-w-0 break-words">{v}</dd></div>)}
          </dl>
        </Panel>
        <Panel title="What the buyer wants">
          <p className="m-0 text-sm whitespace-pre-wrap" style={{ color: t.summary ? "var(--nl-text)" : "var(--nl-text-muted)" }}>{t.summary || "Not filled in yet: Edit details to add a short summary from the ITT."}</p>
        </Panel>
        <Panel title="Notes">
          <textarea aria-label="Notes" style={{ ...inp, minHeight: 110 }} value={notes} onChange={e => setNotes(e.target.value)} onBlur={() => { if (notes !== (t.notes ?? "")) patch({ notes }); }} placeholder="Anything the bid team should know" />
        </Panel>
      </div>

      <div className="flex flex-col gap-4 min-w-0">
        <Panel title="Stage">
          <div className="flex flex-col gap-2">
            <select aria-label="Stage" style={inp} value={t.stage} onChange={e => {
              if (e.target.value === "result") { if (t.full) setAskResult(true); else alertDialog("Directors and BD record the result."); return; }
              patch({ stage: e.target.value });
            }}>
              {TENDER_STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            {t.stage === "result" && <span className="text-sm">Result: <strong>{OUTCOME_LABEL[t.outcome ?? ""] ?? "—"}</strong>{t.resultAt ? `, ${day(t.resultAt)}` : ""}</span>}
            {t.decision && <span className="text-sm" style={{ color: "var(--nl-text-muted)" }}>{t.decision === "go" ? "Go" : "No-go"} decided by {t.decidedBy?.name ?? "—"}, {day(t.decidedAt)}. <Link href={`/tenders/${t.id}?section=gonogo`} className="underline" style={{ color: "var(--nl-text)" }}>Go / no-go</Link></span>}
            {!t.decision && t.stage !== "result" && <Link href={`/tenders/${t.id}?section=gonogo`} className="text-sm underline" style={{ color: BID_ACCENT }}>Go / no-go not decided yet →</Link>}
          </div>
        </Panel>
        <Panel title="Bid team">
          {team.length ? (
            <ul className="m-0 p-0 list-none flex flex-col gap-1">
              {team.map(p => <li key={p.id} className="text-sm">{p.name}{p.id === t.leadId ? <span style={{ color: "var(--nl-text-muted)" }}> · bid lead</span> : null}</li>)}
            </ul>
          ) : <p className="m-0 text-sm" style={{ color: "var(--nl-text-muted)" }}>No one yet.</p>}
          <p className="text-xs mb-0" style={{ color: "var(--nl-text-muted)" }}>People on the bid can open it even without BD access. {t.full ? "Change the team with Edit details." : ""}</p>
        </Panel>
        <TimeLog t={t} staff={staff} save={save} />
      </div>

      {askResult && (
        <Modal title="How did it end?" onClose={() => setAskResult(false)}>
          <div className="flex flex-wrap gap-2">
            {(["won", "lost", "withdrawn"] as const).map(o => (
              <button key={o} type="button" className={`nl-btn ${o === "won" ? "nl-btn-primary" : "nl-btn-outline"}`} onClick={async () => { setAskResult(false); await patch({ stage: "result", outcome: o }); }}>{OUTCOME_LABEL[o]}</button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function TimeLog({ t, staff, save }: { t: TenderDetail; staff: { id: number; name: string }[]; save: (url: string, method: string, body?: unknown) => Promise<boolean> }) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  const [f, setF] = useState({ date: today, hours: "", note: "", userId: "" });
  const tot = timeTotals(t.time);
  return (
    <Panel title="Bid-writing time">
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm">
          <strong>{+tot.hours.toFixed(2)} hours</strong> ({+tot.days.toFixed(1)} days)
          {t.full && tot.hours > 0 && <> · <strong>{money(tot.cost)}</strong> in staff time{tot.unratedHours ? ` (${+tot.unratedHours.toFixed(2)} hours with no cost rate)` : ""}</>}
        </p>
        <form className="grid gap-2" style={{ gridTemplateColumns: "1fr 90px" }} onSubmit={async e => {
          e.preventDefault();
          if (await save(`/api/tenders/${t.id}/time`, "POST", { date: f.date, hours: Number(f.hours), note: f.note, userId: f.userId || undefined })) setF({ ...f, hours: "", note: "" });
        }}>
          <Field label="Day"><input style={inp} type="date" value={f.date} max={today} onChange={e => setF({ ...f, date: e.target.value })} required /></Field>
          <Field label="Hours"><input style={inp} type="number" min={0.25} max={24} step={0.25} value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} required /></Field>
          {t.full && (
            <div className="col-span-2"><Field label="Who">
              <select style={inp} value={f.userId} onChange={e => setF({ ...f, userId: e.target.value })}><option value="">Me</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            </Field></div>
          )}
          <div className="col-span-2"><Field label="What on (optional)"><input style={inp} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="e.g. Method statement draft" /></Field></div>
          <div className="col-span-2"><button type="submit" className="nl-btn nl-btn-outline">Log time</button></div>
        </form>
        {t.time.length > 0 && (
          <ul className="m-0 p-0 list-none flex flex-col">
            {t.time.map(e => (
              <li key={e.id} className="flex items-start gap-2 py-2 text-sm" style={{ borderTop: "1px solid var(--nl-border)" }}>
                <span className="min-w-0 flex-1">{day(e.date)} · {e.user.name} · <strong>{e.hours}h</strong>{e.note ? <span style={{ color: "var(--nl-text-muted)" }}> · {e.note}</span> : null}</span>
                {(e.mine || t.full) && <button type="button" className="text-xs underline nl-focus" style={{ color: "var(--nl-text-muted)" }} aria-label={`Remove ${e.hours} hours on ${day(e.date)}`} onClick={() => save(`/api/tenders/${t.id}/time?entry=${e.id}`, "DELETE")}>Remove</button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}

// ── Go / no-go ────────────────────────────────────────────────────────────────

const SCORE_STYLE: Record<Score, React.CSSProperties> = {
  strong: { background: "#10301f", color: "var(--nl-good)", borderColor: "#2f7a52" },
  partly: { background: "var(--nl-warn-bg)", color: "var(--nl-warn)", borderColor: "var(--nl-warn-border)" },
  check: { background: "var(--nl-warn-bg)", color: "var(--nl-warn)", borderColor: "var(--nl-warn-border)" },
  weak: { background: "#3a1414", color: "var(--nl-bad)", borderColor: "#a04040" },
};

function GoNoGo({ t, setT, patch }: { t: TenderDetail; setT: (t: TenderDetail) => void; patch: (b: Record<string, unknown>) => Promise<boolean> }) {
  const [checks, setChecks] = useState<Checks>(t.checks);
  const [noGo, setNoGo] = useState(false);
  const [reason, setReason] = useState("");
  const loggedDays = timeTotals(t.time).days;
  const hintFor = (k: CheckKey, hint: string) => (k === "value" && t.value != null ? `${shortMoney(t.value)}${t.framework ? " framework" : ""} · days to write?${loggedDays ? ` (${+loggedDays.toFixed(1)} logged so far)` : ""}` : hint);
  const store = (next: Checks) => { setChecks(next); patch({ checks: next }); };

  async function decide(decision: "go" | "nogo" | null, why?: string) {
    const r = await send(`/api/tenders/${t.id}/decision`, "POST", { decision, reason: why });
    if (!r.ok) return alertDialog(r.error);
    setT(r.data);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title="Go / no-go">
        <div className="flex flex-col">
          {CHECKS.map(c => {
            const v = checks[c.key] ?? { score: null, note: "" };
            return (
              <div key={c.key} className="grid gap-2 py-3 items-center" style={{ borderTop: "1px solid var(--nl-border)", gridTemplateColumns: "minmax(150px, 1fr) minmax(0, 1.4fr) 120px" }}>
                <span className="font-bold text-sm">{c.label}</span>
                <input aria-label={`${c.label}: note`} style={{ ...inp, minHeight: 36 }} defaultValue={v.note} placeholder={hintFor(c.key, c.hint)}
                  onBlur={e => { if (e.target.value !== v.note) store({ ...checks, [c.key]: { ...v, note: e.target.value } }); }} />
                <select aria-label={`${c.label}: score`} value={v.score ?? ""} onChange={e => store({ ...checks, [c.key]: { ...v, score: (e.target.value || null) as Score | null } })}
                  className="nl-focus" style={{ ...inp, minHeight: 36, fontWeight: 700, ...(v.score ? SCORE_STYLE[v.score] : {}) }}>
                  <option value="">Score…</option>
                  {SCORES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center gap-2 pt-3" style={{ borderTop: "1px solid var(--nl-border)" }}>
            {t.decision ? (
              <>
                <span className="text-sm"><strong>{t.decision === "go" ? "Go" : "No-go"}</strong> · {t.decidedBy?.name ?? "—"}, {day(t.decidedAt)}{t.decisionReason ? ` · "${t.decisionReason}"` : ""}</span>
                {t.canDecide && <button type="button" className="nl-btn nl-btn-outline ml-auto" onClick={async () => { if (await confirmDialog("Undo the decision? The tender goes back to Deciding.")) decide(null); }}>Undo decision</button>}
              </>
            ) : t.canDecide ? (
              <>
                <button type="button" className="nl-btn nl-btn-outline" onClick={() => setNoGo(true)}>No-go, log the reason</button>
                <button type="button" className="nl-btn nl-btn-primary" onClick={() => decide("go")}>Go: set up the bid</button>
              </>
            ) : <span className="text-sm" style={{ color: "var(--nl-text-muted)" }}>Fill in the checks; a director or BD makes the call.</span>}
          </div>
        </div>
      </Panel>
      <Panel title="What the buyer wants">
        <p className="m-0 text-sm whitespace-pre-wrap" style={{ color: t.summary ? "var(--nl-text)" : "var(--nl-text-muted)" }}>{t.summary || "Not filled in yet."}</p>
        <dl className="m-0 mt-3 flex flex-col">
          {([["Award criteria", t.awardCriteria ?? "—"], ["Enquiries close", t.clarifyBy ? closeLabel(t.clarifyBy) : "—"], ["Contract", t.contractStart || t.contractEnd ? `${day(t.contractStart)} to ${day(t.contractEnd)}` : "—"]] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-2 text-sm" style={{ borderTop: "1px solid var(--nl-border)" }}><dt style={{ color: "var(--nl-text-muted)" }}>{k}</dt><dd className="m-0 font-bold text-right">{v}</dd></div>
          ))}
        </dl>
      </Panel>

      {noGo && (
        <Modal title="No-go: why?" onClose={() => setNoGo(false)}>
          <form className="flex flex-col gap-3" onSubmit={async e => { e.preventDefault(); if (!reason.trim()) return; setNoGo(false); await decide("nogo", reason); }}>
            <Field label="Reason (kept for reporting)"><textarea style={{ ...inp, minHeight: 90 }} value={reason} onChange={e => setReason(e.target.value)} autoFocus required placeholder="e.g. Dates clash with the Edinburgh run" /></Field>
            <div className="flex gap-2 justify-end">
              <button type="button" className="nl-btn nl-btn-outline" onClick={() => setNoGo(false)}>Cancel</button>
              <button type="submit" className="nl-btn nl-btn-primary">Record no-go</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
