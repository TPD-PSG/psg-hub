"use client";

// Events stage 5.3: ✦ Ask Claude on an event. Pick a job (or ask a question); Claude answers from this event's facts.
// Every answer is kept as a draft until someone checks it and marks it reviewed.
import { useEffect, useState } from "react";
import { Check, Copy, Sparkles, Trash2 } from "lucide-react";
import { Button, Chip } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { inputStyle } from "../eventUi";

type Task = { key: string; label: string; line: string };
type Draft = { id: number; task: string; question: string | null; text: string; status: string; createdByName: string; reviewedBy: string | null; createdAt: string };
const muted = { color: "var(--nl-text-muted)" } as const;
const when = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function AskClaude({ eventId, onClose }: { eventId: number; onClose: () => void }) {
  const base = `/api/event-records/${eventId}/claude`;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) { setTasks(j.tasks); setDrafts(j.drafts); setOpen(j.drafts[0]?.id ?? null); } else setMsg(j.error ?? "Couldn't open Ask Claude"); }).catch(() => null);
  }, [base]);
  async function ask(task: string) {
    setMsg(null); setBusy(task);
    const r = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ task, question: task === "ask" ? q : undefined }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(null);
    if (!r?.ok) { setMsg(j.error ?? "Claude couldn't answer just now"); return; }
    setDrafts(j.drafts); setOpen(j.draft.id); if (task === "ask") setQ("");
  }
  async function change(id: number, method: string, body?: unknown) {
    const r = await fetch(`${base}/${id}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setDrafts(j.drafts); else setMsg(j.error ?? "That didn't save");
  }
  const label = (k: string) => tasks.find(t => t.key === k)?.label ?? "Ask";
  const shown = drafts.find(d => d.id === open) ?? null;

  return (
    <Modal title="✦ Ask Claude" onClose={onClose}>
      <div className="nl-scope flex flex-col gap-4">
        <p className="text-sm m-0" style={muted}>Claude works only from this event&apos;s details in the Hub, and only the parts your role sees. What it writes is a draft: check it before you use it, then mark it reviewed.</p>
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
          {tasks.filter(t => t.key !== "ask").map(t => (
            <button key={t.key} type="button" disabled={!!busy} onClick={() => void ask(t.key)} className="nl-focus text-left p-3 flex flex-col gap-1" style={{ border: "1px solid var(--nl-border)", background: "var(--nl-panel)", color: "var(--nl-text)", cursor: busy ? "wait" : "pointer", opacity: busy && busy !== t.key ? 0.6 : 1 }}>
              <span className="flex items-center gap-1 font-semibold text-sm"><Sparkles size={14} />{busy === t.key ? "Writing…" : t.label}</span>
              <span className="text-xs" style={muted}>{t.line}</span>
            </button>
          ))}
        </div>
        {tasks.some(t => t.key === "ask") && (
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (q.trim()) void ask("ask"); }}>
            <input aria-label="Ask Claude about this event" style={{ ...inputStyle, flex: 1 }} placeholder="Ask anything about this event, e.g. Which suppliers still need certificates?" value={q} onChange={e => setQ(e.target.value)} disabled={!!busy} />
            <Button type="submit" disabled={!!busy || !q.trim()}>{busy === "ask" ? "Asking…" : "Ask"}</Button>
          </form>
        )}
        {msg && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p>}
        {drafts.length > 0 && (
          <div className="flex flex-col gap-3">
            <ul className="m-0 p-0 flex gap-1" style={{ listStyle: "none", overflowX: "auto" }}>
              {drafts.map(d => (
                <li key={d.id} className="shrink-0" style={{ maxWidth: 200 }}><button type="button" onClick={() => setOpen(d.id)} className="nl-focus w-full text-left p-2 text-sm" style={{ border: "1px solid var(--nl-border)", background: d.id === open ? "var(--nl-surface-2)" : "none", color: "var(--nl-text)", cursor: "pointer" }}>
                  <span className="font-semibold block">{d.task === "ask" ? (d.question ?? "Question").slice(0, 60) : label(d.task)}</span>
                  <span className="text-xs flex items-center gap-1" style={muted}>{when(d.createdAt)} · {d.status === "reviewed" ? <span style={{ color: "var(--nl-good)" }}>reviewed</span> : "draft"}</span>
                </button></li>
              ))}
            </ul>
            {shown && (
              <div className="flex flex-col gap-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {shown.status === "reviewed" ? <Chip tone="good">{`Reviewed by ${shown.reviewedBy ?? "someone"}`}</Chip> : <Chip tone="warn">Draft: check before using</Chip>}
                  <span className="text-xs" style={muted}>{`Asked by ${shown.createdByName}, ${when(shown.createdAt)}`}</span>
                  <span className="flex gap-2 w-full justify-end">
                    <Button kind="outline" icon={Copy} onClick={() => void navigator.clipboard?.writeText(shown.text)}>Copy</Button>
                    {shown.status === "reviewed" ? <Button kind="outline" onClick={() => void change(shown.id, "PUT", { reviewed: false })}>Back to draft</Button> : <Button icon={Check} onClick={() => void change(shown.id, "PUT", { reviewed: true })}>Mark reviewed</Button>}
                    <button type="button" aria-label="Take this draft off" className="nl-focus" style={{ background: "none", border: 0, cursor: "pointer", color: "var(--nl-text-muted)" }} onClick={() => { if (window.confirm("Take this draft off?")) void change(shown.id, "DELETE"); }}><Trash2 size={16} /></button>
                  </span>
                </div>
                {shown.question && <p className="text-sm m-0 font-semibold">{shown.question}</p>}
                <div className="text-sm p-3" style={{ border: "1px solid var(--nl-border)", whiteSpace: "pre-wrap", maxHeight: 420, overflowY: "auto", lineHeight: 1.5 }}>{shown.text}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
