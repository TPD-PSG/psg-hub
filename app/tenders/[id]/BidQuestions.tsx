"use client";

// Questions (build brief, screen 3, stage 3): every question from the buyer as a row, and an editor
// for our answer with a live word count, Draft with AI, Check against question and Send for review.
// The side panel suggests library answers and case studies to insert, and shows what the last
// check found missing. Answers keep a version history; Ready only once someone approves.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { History, Plus, Sparkles } from "lucide-react";
import { Button, Chip, EmptyState, StatTile } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { Q_STATUS_LABEL, Q_STATUS_TONE, limitState, rankLibrary, readyCount } from "@/lib/bidCore";
import { TOPIC_LABEL } from "@/lib/tenderLibraryCore";
import { BID_ACCENT, Field, inp } from "../tenderUi";
import { sendBid, type BidData, type Question } from "./bidTypes";
import type { TenderDetail } from "./TenderView";

const muted = { color: "var(--nl-text-muted)" } as const;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" }) : null);
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

// A network failure becomes an error message, so the busy flag always resets.
const OFFLINE = "Couldn't reach the Hub. Check your connection and try again.";

export default function BidQuestions({ t, initial }: { t: TenderDetail; initial: BidData }) {
  const router = useRouter();
  const params = useSearchParams();
  const [bid, setBid] = useState(initial);
  const [selId, setSelId] = useState<number | null>(() => Number(params?.get("q")) || initial.questions[0]?.id || null);
  const [adding, setAdding] = useState(false);
  const [dirty, setDirty] = useState(false);
  const sel = bid.questions.find(q => q.id === selId) ?? bid.questions[0] ?? null;
  const { ready, total } = readyCount(bid.questions);

  async function pick(id: number) {
    if (id === sel?.id) return;
    if (dirty && !(await confirmDialog("You have changes to this answer that aren't saved. Leave them?", { confirmLabel: "Leave them" }))) return;
    setDirty(false);
    setSelId(id);
    router.replace(`/tenders/${t.id}?section=questions&q=${id}`, { scroll: false });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        <StatTile label="Questions" value={total ? `${ready} of ${total} ready` : "None yet"} tone={total && ready === total ? "good" : undefined} />
        <StatTile label="Needs review" value={bid.questions.filter(q => q.status === "review").length} />
        <StatTile label="Not started" value={bid.questions.filter(q => q.status === "not_started").length} tone={bid.questions.some(q => q.status === "not_started") ? "warn" : undefined} />
        <StatTile label="Documents from buyer" value={bid.documents.length} href={`/tenders/${t.id}?section=documents`} />
      </div>

      {total === 0 ? (
        <div className="nl-panel">
          <EmptyState title="No questions yet" line="Upload the buyer's documents and let AI read the questions out of them, or add them by hand."
            action={<div className="flex flex-wrap gap-2"><Button href={`/tenders/${t.id}?section=documents`}>Documents from buyer</Button><Button kind="outline" icon={Plus} onClick={() => setAdding(true)}>Add a question</Button></div>} />
        </div>
      ) : (
        <section className="nl-panel flex flex-col" aria-label="Questions">
          {bid.questions.map(q => (
            <button key={q.id} type="button" onClick={() => pick(q.id)} aria-current={q.id === sel?.id ? "true" : undefined} className="nl-row nl-focus grid items-center gap-3 px-4 py-2.5 text-left"
              style={{ width: "100%", gridTemplateColumns: "48px minmax(0, 1fr) auto auto auto", background: q.id === sel?.id ? "var(--nl-panel-active)" : "transparent", borderLeft: `3px solid ${q.id === sel?.id ? BID_ACCENT : "transparent"}`, borderBottom: "1px solid var(--nl-border)", color: "var(--nl-text)", cursor: "pointer" }}>
              <span className="font-bold text-sm">{q.number}</span>
              <span className="text-sm min-w-0" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{q.wording}</span>
              <span className="text-xs nl-desktop-only" style={muted}>{q.weighting != null ? `${q.weighting}%` : ""}</span>
              <span className="text-xs nl-desktop-only" style={muted}>{q.wordLimit ? `${q.wordLimit.toLocaleString("en-GB")} words` : q.charLimit ? `${q.charLimit.toLocaleString("en-GB")} chars` : ""}</span>
              <Chip tone={Q_STATUS_TONE[q.status]}>{Q_STATUS_LABEL[q.status] ?? q.status}</Chip>
            </button>
          ))}
          <div className="px-4 py-2"><button type="button" className="text-sm font-semibold nl-focus" style={{ color: BID_ACCENT, background: "none", border: 0, cursor: "pointer" }} onClick={() => setAdding(true)}>+ Add a question</button></div>
        </section>
      )}

      {sel && <Editor key={sel.id} t={t} q={sel} bid={bid} setBid={setBid} setDirty={setDirty} />}
      {adding && <QuestionForm t={t} q={null} staff={bid.staff} onClose={() => setAdding(false)} setBid={d => { setBid(d); const last = d.questions[d.questions.length - 1]; if (last) setSelId(last.id); }} />}
    </div>
  );
}

// ── The answer editor and its side panel ──────────────────────────────────────

function Editor({ t, q, bid, setBid, setDirty }: { t: TenderDetail; q: Question; bid: BidData; setBid: (d: BidData) => void; setDirty: (b: boolean) => void }) {
  const [text, setText] = useState(q.answer);
  const [inserted, setInserted] = useState<{ library: number[]; cases: number[] }>({ library: [], cases: [] });
  const [forAi, setForAi] = useState<{ library: number[]; cases: number[] }>(() => ({ library: q.libraryUsed, cases: q.casesUsed }));
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [asking, setAsking] = useState(false);
  const [search, setSearch] = useState("");
  const dirty = text !== q.answer;
  useEffect(() => setDirty(dirty), [dirty, setDirty]);
  // A fresh answer from the server (save, AI draft, restore) replaces the editor's text
  const [seen, setSeen] = useState(q.answer);
  if (seen !== q.answer) { setSeen(q.answer); setText(q.answer); }

  const lim = limitState(text, q.wordLimit, q.charLimit);
  const suggestions = useMemo(() => {
    const s = search.trim().toLowerCase();
    const lib = s ? bid.library.filter(l => `${l.title} ${l.text}`.toLowerCase().includes(s)).slice(0, 6) : rankLibrary(q, bid.library.map(l => ({ ...l, topic: TOPIC_LABEL[l.topic] ?? l.topic })), 4);
    const cases = s ? bid.cases.filter(c => `${c.title} ${c.text}`.toLowerCase().includes(s)).slice(0, 4) : rankLibrary(q, bid.cases.map(c => ({ ...c, extra: c.sectors })), 2);
    // Anything already chosen for this answer stays in view
    const keepLib = bid.library.filter(l => forAi.library.includes(l.id) && !lib.some(x => x.id === l.id));
    const keepCases = bid.cases.filter(c => forAi.cases.includes(c.id) && !cases.some(x => x.id === c.id));
    return { lib: [...keepLib, ...lib], cases: [...keepCases, ...cases] };
  }, [q, bid.library, bid.cases, search, forAi]);

  const ready = q.status === "ready";
  const source = inserted.library.length || inserted.cases.length ? "library" : "edit";
  async function save() {
    setBusy("save");
    const e = await sendBid(`/api/tenders/${t.id}/questions/${q.id}`, "PATCH", { answer: text, source, libraryIds: inserted.library, caseIds: inserted.cases }, setBid).catch(() => OFFLINE);
    setBusy(null);
    if (e) return alertDialog(e);
    setInserted({ library: [], cases: [] });
  }
  async function draft() {
    if (text.trim() && !(await confirmDialog("Draft a new version with AI? It builds on what's in the box now; the current text stays in the history.", { confirmLabel: "Draft it" }))) return;
    setBusy("draft");
    const e = await sendBid(`/api/tenders/${t.id}/questions/${q.id}/draft`, "POST", { libraryIds: forAi.library, caseIds: forAi.cases, current: text }, setBid).catch(() => OFFLINE);
    setBusy(null);
    if (e) await alertDialog(e);
  }
  async function check() {
    if (dirty) await save();
    setBusy("check");
    const e = await sendBid(`/api/tenders/${t.id}/questions/${q.id}/check`, "POST", {}, setBid).catch(() => OFFLINE);
    setBusy(null);
    if (e) await alertDialog(e);
  }
  async function review(body: Record<string, unknown>) {
    if (dirty) await save();
    setBusy("review");
    const e = await sendBid(`/api/tenders/${t.id}/questions/${q.id}/review`, "POST", body, setBid).catch(() => OFFLINE);
    setBusy(null);
    if (e) await alertDialog(e);
    return !e;
  }
  function insert(kind: "library" | "cases", id: number, body: string) {
    if (ready && !text.trim()) return;
    setText(cur => (cur.trim() ? `${cur.trimEnd()}\n\n${body}` : body));
    setInserted(x => ({ ...x, [kind]: [...new Set([...x[kind], id])] }));
    setForAi(x => ({ ...x, [kind]: [...new Set([...x[kind], id])] }));
  }
  const toggleAi = (kind: "library" | "cases", id: number) => setForAi(x => ({ ...x, [kind]: x[kind].includes(id) ? x[kind].filter(v => v !== id) : [...x[kind], id] }));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]" style={{ alignItems: "start" }}>
      <section className="nl-panel flex flex-col gap-3 p-4 min-w-0" aria-label={`Question ${q.number}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="nl-caps">Question {q.number}{q.weighting != null ? ` · weighting ${q.weighting}%` : ""}{q.wordLimit ? ` · ${q.wordLimit.toLocaleString("en-GB")} words` : ""}{q.charLimit ? ` · ${q.charLimit.toLocaleString("en-GB")} characters` : ""}</span>
          <span className="ml-auto flex flex-wrap gap-3 text-xs">
            {q.versions > 0 && <button type="button" className="underline nl-focus inline-flex items-center gap-1" style={{ ...muted, background: "none", border: 0, cursor: "pointer" }} onClick={() => setHistory(true)}><History size={13} aria-hidden="true" /> History ({q.versions})</button>}
            <button type="button" className="underline nl-focus" style={{ ...muted, background: "none", border: 0, cursor: "pointer" }} onClick={() => setEditing(true)}>Edit question</button>
          </span>
        </div>
        <p className="m-0 font-bold" style={{ whiteSpace: "pre-wrap" }}>{q.wording}</p>
        <span className="text-xs" style={muted}>
          {q.owner ? `Owner: ${q.owner.name}` : "No owner yet"}{q.dueAt ? ` · draft due ${day(q.dueAt)}` : ""}
          {q.status === "review" && q.reviewer ? ` · with ${q.reviewer.name} for review` : ""}
          {ready && q.approvedBy ? ` · approved by ${q.approvedBy.name}${q.approvedAt ? `, ${day(q.approvedAt)}` : ""}` : ""}
        </span>
        {q.guidance && (
          <details>
            <summary className="text-sm font-semibold" style={{ cursor: "pointer" }}>What the buyer&apos;s documents say it must cover</summary>
            <p className="text-sm mb-0" style={{ ...muted, whiteSpace: "pre-wrap" }}>{q.guidance}</p>
          </details>
        )}
        {q.reviewNote && <div role="status" className="text-sm p-3" style={{ background: "var(--nl-warn-bg)", border: "1px solid var(--nl-warn-border)" }}><strong style={{ color: "var(--nl-warn)" }}>Changes asked for:</strong> {q.reviewNote}</div>}
        {ready && <div className="text-sm p-3" style={{ background: "var(--nl-bg)" }}>Approved and ready. Changing the text takes the approval away, so it needs reviewing again.</div>}
        <textarea value={text} onChange={e => setText(e.target.value)} aria-label="Our answer" placeholder="Write the answer here, insert from the library, or draft it with AI."
          style={{ ...inp, minHeight: 320, resize: "vertical", lineHeight: 1.55 }} />
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm" style={{ color: lim.over ? "var(--nl-bad)" : "var(--nl-text-muted)", fontWeight: lim.over ? 700 : 400 }}>
            {lim.words.toLocaleString("en-GB")}{q.wordLimit ? ` of ${q.wordLimit.toLocaleString("en-GB")}` : ""} words{q.charLimit ? ` · ${lim.chars.toLocaleString("en-GB")} of ${q.charLimit.toLocaleString("en-GB")} characters` : ""}{lim.over ? " · over the limit" : ""}
          </span>
          {lim.pct !== null && (
            <span aria-hidden="true" style={{ flex: "1 1 120px", maxWidth: 220, height: 6, background: "var(--nl-bg)", position: "relative" }}>
              <span style={{ position: "absolute", inset: 0, width: `${Math.min(100, lim.pct * 100)}%`, background: lim.over ? "var(--nl-bad)" : lim.pct >= 0.85 ? "var(--nl-good)" : BID_ACCENT }} />
            </span>
          )}
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="nl-btn nl-btn-outline" onClick={draft} disabled={!!busy || ready}><Sparkles size={16} aria-hidden="true" />{busy === "draft" ? "Drafting…" : "Draft with AI"}</button>
            <button type="button" className="nl-btn nl-btn-outline" onClick={check} disabled={!!busy || !text.trim()}>{busy === "check" ? "Checking…" : "Check against question"}</button>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="nl-btn nl-btn-primary" onClick={save} disabled={!!busy || !dirty}>{busy === "save" ? "Saving…" : dirty ? "Save" : "Saved"}</button>
          {!ready && q.status !== "review" && <button type="button" className="nl-btn nl-btn-outline" onClick={() => setSending(true)} disabled={!!busy || !text.trim()}>Send for review</button>}
          {bid.canApprove && !ready && <button type="button" className="nl-btn nl-btn-outline" onClick={() => review({ action: "approve" })} disabled={!!busy || !text.trim()}>Approve: ready</button>}
          {bid.canApprove && (q.status === "review" || ready) && <button type="button" className="nl-btn nl-btn-outline" onClick={() => setAsking(true)} disabled={!!busy}>Ask for changes</button>}
          {busy === "draft" && <span role="status" className="text-sm" style={muted}>Drafting from the question, the library and the company profile…</span>}
        </div>
      </section>

      <aside className="flex flex-col gap-4 min-w-0">
        <section className="nl-panel flex flex-col gap-2 p-4" aria-label="Use from the library">
          <h2 className="m-0 text-base font-bold">Use from the library</h2>
          <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search the library…" aria-label="Search the library" style={{ ...inp, minHeight: 36 }} />
          {suggestions.lib.length === 0 && suggestions.cases.length === 0 && (
            <span className="text-sm" style={muted}>{bid.library.length || bid.cases.length ? "Nothing in the library matches this question. Try searching." : <>The library is empty. <Link href="/tenders/library" className="underline" style={{ color: "var(--nl-text)" }}>Add answers and case studies</Link>.</>}</span>
          )}
          {suggestions.lib.map(l => (
            <div key={`l${l.id}`} className="flex flex-col gap-1 py-2" style={{ borderTop: "1px solid var(--nl-border)" }}>
              <span className="text-sm font-bold">{l.title}</span>
              <span className="text-xs" style={muted}>Answer · {TOPIC_LABEL[l.topic] ?? l.topic} · used in {l.timesUsed} {l.timesUsed === 1 ? "bid" : "bids"}{l.status === "review" ? " · review due" : ""}</span>
              <span className="flex flex-wrap items-center gap-3 text-xs">
                <button type="button" className="font-bold underline nl-focus" style={{ color: "var(--nl-text)", background: "none", border: 0, cursor: "pointer", padding: 0 }} onClick={() => insert("library", l.id, l.text)} disabled={ready}>Insert →</button>
                <label className="flex items-center gap-1" style={muted}><input type="checkbox" checked={forAi.library.includes(l.id)} onChange={() => toggleAi("library", l.id)} /> Use in AI draft</label>
              </span>
            </div>
          ))}
          {suggestions.cases.map(c => (
            <div key={`c${c.id}`} className="flex flex-col gap-1 py-2" style={{ borderTop: "1px solid var(--nl-border)" }}>
              <span className="text-sm font-bold">Case study: {c.title}</span>
              <span className="text-xs" style={muted}>{[c.audience ? `${c.audience.toLocaleString("en-GB")} audience` : null, c.venue, c.okToName ? null : "client won't be named"].filter(Boolean).join(" · ") || "Case study"}</span>
              <span className="flex flex-wrap items-center gap-3 text-xs">
                <button type="button" className="font-bold underline nl-focus" style={{ color: "var(--nl-text)", background: "none", border: 0, cursor: "pointer", padding: 0 }} onClick={() => insert("cases", c.id, c.text)} disabled={ready}>Insert →</button>
                <label className="flex items-center gap-1" style={muted}><input type="checkbox" checked={forAi.cases.includes(c.id)} onChange={() => toggleAi("cases", c.id)} /> Use in AI draft</label>
              </span>
            </div>
          ))}
        </section>
        {q.check && (
          <section className="flex flex-col gap-2 p-3" aria-label="Check against question" style={{ background: "var(--nl-warn-bg)", border: "1px solid var(--nl-warn-border)" }}>
            <span className="text-xs" style={muted}>Checked {when(q.check.at)}{q.check.at < q.updatedAt && dirty ? " (before your latest changes)" : ""}</span>
            {q.check.gaps.length === 0 ? <span className="text-sm"><strong style={{ color: "var(--nl-good)" }}>Covers everything</strong> the question and guidance ask for.</span>
              : q.check.gaps.map((g, i) => <span key={i} className="text-sm"><strong style={{ color: "var(--nl-warn)" }}>Check:</strong> {g}</span>)}
            {q.check.placeholders > 0 && <span className="text-sm"><strong style={{ color: "var(--nl-warn)" }}>{q.check.placeholders} [placeholder]{q.check.placeholders === 1 ? "" : "s"}</strong> still to fill in.</span>}
          </section>
        )}
      </aside>

      {editing && <QuestionForm t={t} q={q} staff={bid.staff} onClose={() => setEditing(false)} setBid={setBid} canDelete={bid.canApprove} />}
      {history && <HistoryModal t={t} q={q} onClose={() => setHistory(false)} onRestore={v => { setText(v); setHistory(false); }} />}
      {sending && <SendModal staff={bid.staff} defaultId={t.leadId} onClose={() => setSending(false)} onSend={async id => { if (await review({ action: "send", reviewerId: id })) setSending(false); }} />}
      {asking && <AskModal onClose={() => setAsking(false)} onSend={async note => { if (await review({ action: "comment", note })) setAsking(false); }} />}
    </div>
  );
}

// ── Modals ────────────────────────────────────────────────────────────────────

function QuestionForm({ t, q, staff, onClose, setBid, canDelete }: { t: TenderDetail; q: Question | null; staff: { id: number; name: string }[]; onClose: () => void; setBid: (d: BidData) => void; canDelete?: boolean }) {
  const [f, setF] = useState({
    number: q?.number ?? "", wording: q?.wording ?? "", weighting: q?.weighting != null ? String(q.weighting) : "", wordLimit: q?.wordLimit ? String(q.wordLimit) : "",
    charLimit: q?.charLimit ? String(q.charLimit) : "", guidance: q?.guidance ?? "", ownerId: q?.ownerId ? String(q.ownerId) : "", dueAt: q?.dueAt ? q.dueAt.slice(0, 10) : "",
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF(p => ({ ...p, [k]: v }));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const er = await sendBid(q ? `/api/tenders/${t.id}/questions/${q.id}` : `/api/tenders/${t.id}/questions`, q ? "PATCH" : "POST", f, setBid);
    if (er) return setErr(er);
    onClose();
  }
  async function remove() {
    if (!q || !(await confirmDialog(`Delete question ${q.number} and its answer and history? This can't be undone.`, { confirmLabel: "Delete", danger: true }))) return;
    const er = await sendBid(`/api/tenders/${t.id}/questions/${q.id}`, "DELETE", undefined, setBid);
    if (er) return setErr(er);
    onClose();
  }
  return (
    <Modal title={q ? `Question ${q.number}` : "Add a question"} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Number"><input value={f.number} onChange={e => set("number", e.target.value)} placeholder="e.g. 3.2" style={inp} /></Field>
          <Field label="Weighting (%)"><input inputMode="decimal" value={f.weighting} onChange={e => set("weighting", e.target.value)} style={inp} /></Field>
          <Field label="Word limit"><input inputMode="numeric" value={f.wordLimit} onChange={e => set("wordLimit", e.target.value.replace(/[^\d]/g, ""))} style={inp} /></Field>
          <Field label="Character limit"><input inputMode="numeric" value={f.charLimit} onChange={e => set("charLimit", e.target.value.replace(/[^\d]/g, ""))} style={inp} /></Field>
          <Field label="Owner (writes it)">
            <select value={f.ownerId} onChange={e => set("ownerId", e.target.value)} style={inp}><option value="">Nobody yet</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </Field>
          <Field label="Draft due"><input type="date" value={f.dueAt} onChange={e => set("dueAt", e.target.value)} style={inp} /></Field>
        </div>
        <Field label="Wording, exactly as the buyer wrote it"><textarea value={f.wording} onChange={e => set("wording", e.target.value)} required style={{ ...inp, minHeight: 100, resize: "vertical" }} /></Field>
        <Field label="What it must cover (from the specification and marking scheme)"><textarea value={f.guidance} onChange={e => set("guidance", e.target.value)} style={{ ...inp, minHeight: 90, resize: "vertical" }} /></Field>
        {q?.status === "ready" && <span className="text-xs" style={muted}>Changing the wording takes the answer&apos;s approval away.</span>}
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "var(--nl-bad)" }}>{err}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="nl-btn nl-btn-primary">Save</button>
          <button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>Cancel</button>
          {q && canDelete && <button type="button" className="nl-btn nl-btn-outline ml-auto" onClick={remove}>Delete question</button>}
        </div>
      </form>
    </Modal>
  );
}

function HistoryModal({ t, q, onClose, onRestore }: { t: TenderDetail; q: Question; onClose: () => void; onRestore: (text: string) => void }) {
  const [versions, setVersions] = useState<{ id: number; text: string; note: string | null; createdAt: string; savedBy: { name: string } | null }[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    fetch(`/api/tenders/${t.id}/questions/${q.id}`).then(r => (r.ok ? r.json() : { versions: [] })).then(d => setVersions(d.versions)).catch(() => setVersions([]));
  }, [t.id, q.id]);
  return (
    <Modal title={`Question ${q.number}: history`} onClose={onClose}>
      {!versions ? <p className="text-sm" style={muted}>Loading…</p> : versions.length === 0 ? <p className="text-sm" style={muted}>No saved versions yet.</p> : (
        <div className="flex flex-col">
          {versions.map(v => (
            <div key={v.id} className="flex flex-col gap-1 py-2" style={{ borderTop: "1px solid var(--nl-border)" }}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <strong>{v.note ?? "Saved"}</strong>
                <span style={muted}>{when(v.createdAt)}{v.savedBy ? ` · ${v.savedBy.name}` : ""} · {v.text.trim().split(/\s+/).filter(Boolean).length} words</span>
                <span className="ml-auto flex gap-3 text-xs">
                  <button type="button" className="underline nl-focus" style={{ ...muted, background: "none", border: 0, cursor: "pointer" }} onClick={() => setOpen(open === v.id ? null : v.id)}>{open === v.id ? "Hide" : "Show"}</button>
                  {q.status !== "ready" && <button type="button" className="underline nl-focus" style={{ color: "var(--nl-text)", background: "none", border: 0, cursor: "pointer" }} onClick={() => onRestore(v.text)}>Put back in the editor</button>}
                </span>
              </div>
              {open === v.id && <p className="text-sm m-0 p-3" style={{ background: "var(--nl-bg)", whiteSpace: "pre-wrap" }}>{v.text}</p>}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function SendModal({ staff, defaultId, onClose, onSend }: { staff: { id: number; name: string }[]; defaultId: number | null; onClose: () => void; onSend: (id: number) => void }) {
  const [id, setId] = useState(defaultId ? String(defaultId) : "");
  return (
    <Modal title="Send for review" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <Field label="Who reviews it">
          <select value={id} onChange={e => setId(e.target.value)} style={inp}><option value="">Pick someone</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}{s.id === defaultId ? " (bid lead)" : ""}</option>)}</select>
        </Field>
        <span className="text-xs" style={muted}>They&apos;re told, and can approve it or ask for changes. Directors, BD and the bid lead approve answers.</span>
        <div className="flex gap-2"><button type="button" className="nl-btn nl-btn-primary" disabled={!id} onClick={() => onSend(Number(id))}>Send</button><button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  );
}

function AskModal({ onClose, onSend }: { onClose: () => void; onSend: (note: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <Modal title="Ask for changes" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <Field label="What needs changing"><textarea value={note} onChange={e => setNote(e.target.value)} style={{ ...inp, minHeight: 110, resize: "vertical" }} autoFocus /></Field>
        <div className="flex gap-2"><button type="button" className="nl-btn nl-btn-primary" disabled={!note.trim()} onClick={() => onSend(note)}>Send back</button><button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  );
}
