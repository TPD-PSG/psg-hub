"use client";

// Emails to applicants (build plan stage 3, 10 Dec 2026): the disqualify emails offered on the board,
// and general ones for bulk emails. For one company or both. Admins add and change them.
import { useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { Btn, Panel, field, fieldStyle, muted } from "../recUi";

type T = { id: number; companyId: number | null; kind: string; name: string; subject: string; body: string };
type Draft = Omit<T, "id"> & { id: number | null };
const KIND: Record<string, string> = { disqualify: "Disqualify", general: "General" };

export default function EmailTemplatesPanel({ admin, companies }: { admin: boolean; companies: { id: number; name: string }[] }) {
  const [list, setList] = useState<T[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => fetch("/api/recruitment/email-templates", { cache: "no-store" }).then(r => r.json()).then(d => setList(d.templates ?? [])).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const send = async (url: string, method: string, body?: unknown) => {
    setBusy(true);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work."); return false; }
    await load();
    return true;
  };
  const save = async () => {
    if (!draft) return;
    if (await send(draft.id ? `/api/recruitment/email-templates/${draft.id}` : "/api/recruitment/email-templates", draft.id ? "PUT" : "POST", draft)) setDraft(null);
  };
  const company = (id: number | null) => (id ? companies.find(c => c.id === id)?.name ?? "" : "Both companies");
  return (
    <Panel title="Emails to applicants" note="Disqualify emails are offered when you disqualify someone on the board; general ones when you email people. {first_name}, {name}, {job_title} and {company} are filled in."
      actions={admin && !draft ? <Btn onClick={() => setDraft({ id: null, companyId: null, kind: "disqualify", name: "", subject: "", body: "" })}>+ Add an email</Btn> : undefined}>
      {draft && (
        <div className="space-y-2 rounded-lg border p-3 mb-3" style={{ borderColor: "var(--psg-card-border)" }}>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs space-y-1 block" style={muted}><span>Name</span><input className={field} style={fieldStyle} value={draft.name} maxLength={120} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
            <label className="text-xs space-y-1 block" style={muted}><span>Used for</span>
              <select className={field} style={fieldStyle} value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value })}><option value="disqualify">Disqualify</option><option value="general">General</option></select>
            </label>
            <label className="text-xs space-y-1 block" style={muted}><span>Company</span>
              <select className={field} style={fieldStyle} value={draft.companyId ?? ""} onChange={e => setDraft({ ...draft, companyId: Number(e.target.value) || null })}>
                <option value="">Both companies</option>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          </div>
          <label className="text-xs space-y-1 block" style={muted}><span>Subject</span><input className={field} style={fieldStyle} value={draft.subject} maxLength={200} onChange={e => setDraft({ ...draft, subject: e.target.value })} /></label>
          <label className="text-xs space-y-1 block" style={muted}><span>Message</span><textarea className={field} style={{ ...fieldStyle, minHeight: 180 }} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} /></label>
          <div className="flex gap-2"><Btn kind="primary" onClick={save} disabled={busy || !draft.name.trim() || !draft.subject.trim() || !draft.body.trim()}>Save</Btn><Btn onClick={() => setDraft(null)}>Cancel</Btn></div>
        </div>
      )}
      {list === null ? <p className="text-sm m-0" style={muted}>Loading…</p> : list.length ? (
        <ul className="m-0 p-0 list-none text-sm">
          {list.map(t => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
              <div><span className="text-white font-semibold">{t.name}</span> <span style={muted}>· {KIND[t.kind] ?? t.kind} · {company(t.companyId)} · “{t.subject}”</span></div>
              {admin && (
                <div className="flex gap-2">
                  <Btn onClick={() => setDraft({ ...t })}>Edit</Btn>
                  <Btn onClick={async () => { if (await confirmDialog(`Delete the email "${t.name}"?`, { confirmLabel: "Delete", danger: true })) send(`/api/recruitment/email-templates/${t.id}`, "DELETE"); }}>Delete</Btn>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm m-0" style={muted}>None yet.</p>}
    </Panel>
  );
}
