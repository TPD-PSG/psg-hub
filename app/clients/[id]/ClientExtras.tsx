"use client";
// A client's page, stage 2 (13 Dec 2026): money summary (Finance), quotes and jobs, notes and activity, files.
import { useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { StatementDialog } from "@/app/finance/AgedTab";
import { fmtDate, fmtMoney } from "@/lib/format";
import { FILE_KINDS, NOTE_KINDS, guessDue, soundsLikeTask, taskTitleFrom, type ActivityEvent } from "@/lib/clientSummaryCore";

export type Money = { owed: number; overdue: number; paidThisYear: number; avgDaysToPay: number | null; paidCount: number; avgDaysLate?: number | null };
export type QuoteRow = { id: number; number: string; title: string; status: string; sentAt: string | null; validUntil: string | null; createdAt: string; total: number };
export type JobRow = { id: number; number: string; title: string; status: string; startDate: string | null; endDate: string | null };
export type TaskRow = { id: number; title: string; dueDate: string | null; status: string; clientNoteId: number | null; assigneeUser: { id: number; name: string } | null };
export type Person = { id: number; name: string };
export type FileRow = { id: number; kind: string; name: string; size: number; caption: string | null; createdAt: string; uploadedById: number | null; uploadedBy: { id: number; name: string } | null; url: string };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const line = { borderColor: "var(--psg-card-border)" };
const inp = "rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const QUOTE_COLOUR: Record<string, string> = { draft: "#94a3b8", sent: "#60a5fa", accepted: "#4ade80", declined: "#f87171" };
const KIND_LABEL: Record<string, string> = { note: "Note", call: "Call", email: "Email", meeting: "Meeting", quote: "Quote", deal: "Deal", show: "Show", invoice: "Invoice", paid: "Paid" };
const sizeOf = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border" style={card}>
      <div className="px-4 py-3 border-b flex items-center justify-between gap-3" style={line}>
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** What they owe, what's overdue, paid this year, how fast they pay, and a statement. Finance only. */
export function MoneySummary({ clientId, name, money, creditLimit = null }: { clientId: number; name: string; money: Money; creditLimit?: number | null }) {
  const [statement, setStatement] = useState(false);
  const tiles: [string, string, string | null, boolean][] = [
    ["Owes", fmtMoney(money.owed), creditLimit != null ? `credit limit ${fmtMoney(creditLimit, { whole: true })}` : null, creditLimit != null && money.owed > creditLimit + 0.004],
    ["Overdue", fmtMoney(money.overdue), null, money.overdue > 0.004],
    ["Paid this year", fmtMoney(money.paidThisYear, { whole: true }), "from 1 April", false],
    ["Pays in", money.avgDaysToPay == null ? "—" : `${money.avgDaysToPay} days`, money.paidCount ? `average of ${money.paidCount} invoice${money.paidCount === 1 ? "" : "s"}, last 12 months${money.avgDaysLate ? `; ${money.avgDaysLate} days after the due date` : money.avgDaysLate === 0 ? "; on time" : ""}` : "no invoices paid in the last 12 months", (money.avgDaysLate ?? 0) > 7],
  ];
  return (
    <section className="rounded-lg border p-4" style={card} aria-label="Money">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold text-white">Money</h2>
        <button type="button" onClick={() => setStatement(true)} className="text-xs px-3 py-1.5 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Statement</button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {tiles.map(([label, value, sub, red]) => (
          <div key={label}>
            <div className="text-xs uppercase tracking-wide" style={muted}>{label}</div>
            <div className="text-lg font-bold" style={{ color: red ? "#f87171" : "#fff" }}>{value}</div>
            {sub && <div className="text-xs" style={muted}>{sub}</div>}
          </div>
        ))}
      </div>
      {statement && <StatementDialog clientId={clientId} name={name} onClose={() => setStatement(false)} onSent={() => {}} />}
    </section>
  );
}

export function QuotesAndJobs({ quotes, jobs }: { quotes: QuoteRow[]; jobs: JobRow[] }) {
  return (
    <>
      <Section title={`Quotes (${quotes.length})`}>
        {!quotes.length && <p className="px-4 py-4 text-sm" style={muted}>No quotes for this client yet.</p>}
        <ul className="divide-y" style={line}>
          {quotes.map(q => (
            <li key={q.id} style={line}>
              <Link href={`/bd/quotes/${q.id}`} className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-white/5">
                <div className="min-w-0">
                  <div className="text-sm text-white truncate">{q.number} · {q.title}</div>
                  <div className="text-xs" style={muted}>{q.sentAt ? `sent ${fmtDate(q.sentAt)}` : `made ${fmtDate(q.createdAt)}`}{q.validUntil && q.status === "sent" ? ` · valid to ${fmtDate(q.validUntil)}` : ""}</div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs px-2 py-0.5 rounded-full capitalize" style={{ backgroundColor: (QUOTE_COLOUR[q.status] ?? "#888") + "22", color: QUOTE_COLOUR[q.status] ?? "#ccc" }}>{q.status}</span>
                  <div className="text-sm text-white mt-1">{fmtMoney(q.total, { whole: true })}</div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        {!!quotes.length && <p className="px-4 py-2 text-xs border-t" style={{ ...muted, ...line }}>Totals are before VAT.</p>}
      </Section>
      <Section title={`Jobs (${jobs.length})`}>
        {!jobs.length && <p className="px-4 py-4 text-sm" style={muted}>No jobs for this client yet.</p>}
        <ul className="divide-y" style={line}>
          {jobs.map(j => (
            <li key={j.id} style={line}>
              <Link href={`/jobs/${j.id}`} className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-white/5">
                <div className="min-w-0">
                  <div className="text-sm text-white truncate">{j.number} · {j.title}</div>
                  <div className="text-xs" style={muted}>{j.startDate ? fmtDate(j.startDate) : "no dates yet"}{j.endDate && j.endDate !== j.startDate ? ` to ${fmtDate(j.endDate)}` : ""}</div>
                </div>
                <span className="text-xs capitalize shrink-0" style={{ color: j.status === "active" ? "#4ade80" : "var(--psg-muted)" }}>{j.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

/** Notes people add (call, email, meeting, note) mixed with what happened on the Hub, newest first. */
export function NotesAndActivity({ clientId, activity, people, onChange }: { clientId: number; activity: ActivityEvent[]; people: Person[]; onChange: () => void }) {
  const { data: session } = useSession();
  const me = Number((session?.user as { id?: string } | undefined)?.id) || null;
  const admin = (session?.user as { role?: string } | undefined)?.role === "admin";
  const [kind, setKind] = useState("note");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notesOnly, setNotesOnly] = useState(false);
  // A task from the note (13 Dec 2026): offered when the note reads like something to do; the date is guessed
  const [task, setTask] = useState<{ on: boolean; touched: boolean; title: string; who: string; due: string }>({ on: false, touched: false, title: "", who: "", due: "" });
  const [fromNote, setFromNote] = useState<{ noteId: number; title: string; who: string; due: string } | null>(null);
  function typed(v: string) {
    setText(v);
    setTask(t => (t.touched ? t : { ...t, on: soundsLikeTask(v), due: guessDue(v) ?? "", title: "" }));
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    const withTask = task.on ? { task: { title: task.title.trim() || taskTitleFrom(text), assigneeUserId: task.who || (me ?? ""), dueDate: task.due } } : {};
    const r = await fetch(`/api/clients/${clientId}/notes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, text, ...withTask }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { await alertDialog((await r?.json().catch(() => ({})))?.error ?? "That didn't save"); return; }
    const j = await r.json().catch(() => ({}));
    if (j?.taskError) await alertDialog(`The note saved, but not the task: ${j.taskError}`);
    setText(""); setTask({ on: false, touched: false, title: "", who: "", due: "" }); onChange();
  }
  async function makeTask(e: React.FormEvent) {
    e.preventDefault();
    if (!fromNote) return;
    const r = await fetch(`/api/client-notes/${fromNote.noteId}/task`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: fromNote.title, assigneeUserId: fromNote.who || (me ?? ""), dueDate: fromNote.due }) }).catch(() => null);
    if (!r?.ok) { await alertDialog((await r?.json().catch(() => ({})))?.error ?? "That didn't make a task"); return; }
    setFromNote(null); onChange();
  }
  async function remove(id: number) {
    if (!(await confirmDialog("Delete this note?"))) return;
    const r = await fetch(`/api/client-notes/${id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { await alertDialog((await r?.json().catch(() => ({})))?.error ?? "That didn't work"); return; }
    onChange();
  }
  const shown = notesOnly ? activity.filter(a => a.noteId) : activity;
  return (
    <Section title="Notes and activity" action={
      <label className="text-xs flex items-center gap-1.5" style={muted}><input type="checkbox" checked={notesOnly} onChange={e => setNotesOnly(e.target.checked)} /> Notes only</label>
    }>
      <form onSubmit={add} className="px-4 py-3 border-b flex flex-wrap gap-2 items-start" style={line}>
        <select aria-label="Kind of note" value={kind} onChange={e => setKind(e.target.value)} className={inp} style={inpStyle}>
          {NOTE_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
        <textarea aria-label="What happened" value={text} onChange={e => typed(e.target.value)} rows={2} placeholder="e.g. Spoke to Sam about the spring tour; send a quote by Friday"
          className={`${inp} flex-1 min-w-[220px]`} style={inpStyle} />
        <button type="submit" disabled={busy || !text.trim()} className="text-white px-3 py-2 rounded text-sm disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Add</button>
        {text.trim() && (
          <div className="w-full flex flex-wrap items-center gap-2 text-xs" style={muted}>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={task.on} onChange={e => setTask(t => ({ ...t, on: e.target.checked, touched: true }))} /> Make it a task</label>
            {task.on && <>
              <input aria-label="Task title" value={task.title} placeholder={taskTitleFrom(text)} onChange={e => setTask(t => ({ ...t, title: e.target.value, touched: true }))} className="rounded px-2 py-1 text-xs text-white border flex-1 min-w-[180px]" style={inpStyle} />
              <select aria-label="Task for" value={task.who} onChange={e => setTask(t => ({ ...t, who: e.target.value, touched: true }))} className="rounded px-2 py-1 text-xs text-white border" style={inpStyle}>
                <option value="">Me</option>{people.filter(p => p.id !== me).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input aria-label="Task due" type="date" value={task.due} onChange={e => setTask(t => ({ ...t, due: e.target.value, touched: true }))} className="rounded px-2 py-1 text-xs text-white border" style={inpStyle} />
            </>}
          </div>
        )}
      </form>
      {!shown.length && <p className="px-4 py-4 text-sm" style={muted}>{notesOnly ? "No notes yet." : "Nothing yet."}</p>}
      <ul className="divide-y max-h-[520px] overflow-y-auto" style={line}>
        {shown.map((a, i) => {
          const note = !!a.noteId;
          return (
            <li key={`${a.at}-${i}`} className="px-4 py-2.5 flex gap-3 items-start" style={line}>
              <span className="text-[10px] uppercase tracking-wide rounded px-1.5 py-0.5 shrink-0 mt-0.5" style={{ backgroundColor: note ? "rgba(91,141,239,0.18)" : "rgba(255,255,255,0.06)", color: note ? "#93b4f5" : "var(--psg-muted)" }}>{KIND_LABEL[a.kind] ?? a.kind}</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm whitespace-pre-wrap break-words" style={{ color: note ? "#fff" : "var(--psg-muted)" }}>
                  {a.href ? <Link href={a.href} className="hover:underline">{a.text}</Link> : a.text}
                </div>
                <div className="text-xs" style={muted}>{fmtDate(a.at)}{a.by ? ` · ${a.by}` : ""}
                  {note && a.task && <span style={{ color: a.task === "done" ? "#4ade80" : "#93b4f5" }}> · {a.task === "done" ? "task done" : "task to do"}</span>}
                  {note && !a.task && <button type="button" onClick={() => setFromNote({ noteId: a.noteId!, title: taskTitleFrom(a.text), who: "", due: guessDue(a.text) ?? "" })} className="ml-2 text-blue-400">Make a task</button>}
                </div>
                {fromNote && fromNote.noteId === a.noteId && (
                  <form onSubmit={makeTask} className="mt-1.5 flex flex-wrap gap-2 items-center text-xs">
                    <input aria-label="Task title" value={fromNote.title} onChange={e => { const v = e.target.value; setFromNote(x => (x ? { ...x, title: v } : x)); }} className="rounded px-2 py-1 text-xs text-white border flex-1 min-w-[180px]" style={inpStyle} />
                    <select aria-label="Task for" value={fromNote.who} onChange={e => { const v = e.target.value; setFromNote(x => (x ? { ...x, who: v } : x)); }} className="rounded px-2 py-1 text-xs text-white border" style={inpStyle}>
                      <option value="">Me</option>{people.filter(p => p.id !== me).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <input aria-label="Task due" type="date" value={fromNote.due} onChange={e => { const v = e.target.value; setFromNote(x => (x ? { ...x, due: v } : x)); }} className="rounded px-2 py-1 text-xs text-white border" style={inpStyle} />
                    <button type="submit" className="px-2 py-1 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Make task</button>
                    <button type="button" onClick={() => setFromNote(null)} style={muted}>Cancel</button>
                  </form>
                )}
              </div>
              {note && (admin || (me && a.byId === me)) && (
                <button type="button" onClick={() => remove(a.noteId!)} className="text-xs shrink-0" style={muted} aria-label="Delete note">Delete</button>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Contracts, terms, PO paperwork, credit forms. */
export function ClientFiles({ clientId, files, onChange }: { clientId: number; files: FileRow[]; onChange: () => void }) {
  const { data: session } = useSession();
  const me = Number((session?.user as { id?: string } | undefined)?.id) || null;
  const admin = (session?.user as { role?: string } | undefined)?.role === "admin";
  const [kind, setKind] = useState("contract");
  const [busy, setBusy] = useState(false);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    const form = new FormData();
    form.set("kind", kind);
    for (const f of Array.from(list)) form.append("files", f);
    setBusy(true);
    const r = await fetch(`/api/clients/${clientId}/files`, { method: "POST", body: form }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { await alertDialog((await r?.json().catch(() => ({})))?.error ?? "That didn't upload"); return; }
    onChange();
  }
  async function remove(f: FileRow) {
    if (!(await confirmDialog(`Delete ${f.name}?`))) return;
    const r = await fetch(`/api/client-files/${f.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { await alertDialog((await r?.json().catch(() => ({})))?.error ?? "That didn't work"); return; }
    onChange();
  }
  return (
    <Section title={`Files (${files.length})`} action={
      <div className="flex items-center gap-2">
        <select aria-label="Kind of file" value={kind} onChange={e => setKind(e.target.value)} className="rounded px-2 py-1 text-xs text-white border" style={inpStyle}>
          {FILE_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
        <label className={`text-xs text-blue-400 cursor-pointer ${busy ? "opacity-50" : ""}`}>
          {busy ? "Uploading…" : "+ Upload"}
          <input type="file" multiple className="sr-only" disabled={busy} onChange={e => { upload(e.target.files); e.target.value = ""; }} />
        </label>
      </div>
    }>
      {!files.length && <p className="px-4 py-4 text-sm" style={muted}>No files yet. Keep contracts, terms, PO paperwork and credit forms here.</p>}
      <ul className="divide-y" style={line}>
        {files.map(f => (
          <li key={f.id} className="px-4 py-2.5 flex items-start justify-between gap-3" style={line}>
            <div className="min-w-0">
              <a href={f.url} target="_blank" rel="noreferrer" className="text-sm text-blue-400 hover:underline break-all">{f.name}</a>
              <div className="text-xs" style={muted}>{FILE_KINDS.find(k => k.key === f.kind)?.label ?? f.kind} · {sizeOf(f.size)} · {fmtDate(f.createdAt)}{f.uploadedBy ? ` · ${f.uploadedBy.name}` : ""}</div>
            </div>
            {(admin || (me && f.uploadedById === me)) && <button type="button" onClick={() => remove(f)} className="text-xs shrink-0" style={muted}>Delete</button>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The client's tasks still to do (13 Dec 2026), with a tick to mark one done. They're on My tasks too. */
export function ClientTasks({ clientId, tasks, onChange }: { clientId: number; tasks: TaskRow[]; onChange: () => void }) {
  async function tick(t: TaskRow) {
    const r = await fetch(`/api/clients/${clientId}/tasks/${t.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done: true }) }).catch(() => null);
    if (!r?.ok) { await alertDialog("That didn't save"); return; }
    onChange();
  }
  if (!tasks.length) return null;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Section title={`Tasks (${tasks.length})`}>
      <ul className="divide-y" style={line}>
        {tasks.map(t => (
          <li key={t.id} className="px-4 py-2.5 flex items-start gap-3" style={line}>
            <input type="checkbox" className="mt-1" aria-label={`Done: ${t.title}`} onChange={() => tick(t)} />
            <div className="min-w-0 flex-1">
              <div className="text-sm text-white break-words">{t.title}</div>
              <div className="text-xs" style={muted}>{t.assigneeUser?.name ?? "Nobody"}{t.dueDate && <span style={{ color: t.dueDate.slice(0, 10) < today ? "#f87171" : undefined }}> · due {fmtDate(t.dueDate)}</span>}</div>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
