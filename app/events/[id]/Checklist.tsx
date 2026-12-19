"use client";

// Events stage 1.5 (19 Dec 2026, mock-up "Checklist"): the countdown checklist. Dates count back from the
// build; tick an item off when it's done. The events lead, PM and directors change it; Finance look.
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { checklistWhen } from "@/lib/eventsCore";
import { inputStyle } from "../eventUi";

type Item = { id: number; weeks: number; title: string; who: string | null; owner: string | null; ownDate: boolean; due: string | null; doneAt: string | null; status: { label: string; tone: "good" | "bad" | "warn" | null } };
type List = { build: string | null; template: string | null; templates: { id: number; name: string; eventType: string | null }[]; items: Item[] };

const dm = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "–");
const WHO = ["Events lead", "PM", "Site manager", "Head of H&S", "Finance"];

export default function ChecklistPanel({ eventId, canEdit, teamRoles }: { eventId: number; canEdit: boolean; teamRoles: string[] }) {
  const [list, setList] = useState<List | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [picking, setPicking] = useState(false);
  const base = `/api/event-records/${eventId}/checklist`;

  useEffect(() => {
    fetch(base).then(async r => { const d = await r.json().catch(() => ({})); if (r.ok) setList(d); else setError(d.error ?? "Couldn't load the checklist"); }).catch(() => setError("Couldn't load the checklist"));
  }, [base]);

  async function send(url: string, method: string, body?: unknown) {
    setError("");
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.error ?? "That didn't save"); return false; }
    setList(d);
    return true;
  }

  const items = list?.items ?? [];
  const done = items.filter(i => i.doneAt).length;
  const late = items.filter(i => i.status.tone === "bad").length;
  const who = [...new Set([...WHO, ...teamRoles])];

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Countdown checklist">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {list?.template && <Chip>{list.template}</Chip>}
          {items.length > 0 && <span className="text-sm" style={{ color: "var(--nl-text-muted)" }}>{done} of {items.length} done{late ? ` · ${late} late` : ""}</span>}
          {canEdit && (
            <div className="ml-auto flex gap-2">
              <Button kind="outline" onClick={() => setPicking(true)}>Add from a template</Button>
              <Button icon={Plus} onClick={() => setEditing("new")}>Add item</Button>
            </div>
          )}
        </div>
        {error && <p role="alert" className="text-sm m-0 mb-2" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        {!list && !error && <p className="text-sm m-0">Loading…</p>}
        {list && !items.length && <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>Nothing on the checklist yet.{canEdit ? " Add items one by one, or add a template's." : ""}</p>}
        {items.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead><tr className="nl-caps text-left">{["When", "Item", "Who", "Due", "Status"].map(h => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
              <tbody>
                {items.map(i => (
                  <tr key={i.id} style={{ borderTop: "1px solid var(--nl-border)" }}>
                    <td className="py-2 pr-2 whitespace-nowrap" style={{ color: "var(--nl-text-muted)" }}>{checklistWhen(i.weeks)}</td>
                    <td className="py-2 pr-2">
                      {canEdit ? <button type="button" className="nl-focus text-left" style={{ background: "none", border: 0, padding: 0, color: "var(--nl-text)", cursor: "pointer", textDecoration: i.doneAt ? "line-through" : undefined }} onClick={() => setEditing(i)}>{i.title}</button>
                        : <span style={{ textDecoration: i.doneAt ? "line-through" : undefined }}>{i.title}</span>}
                    </td>
                    <td className="py-2 pr-2">{i.owner ?? i.who ?? "–"}{i.owner && i.who && i.owner !== i.who && <div className="text-xs" style={{ color: "var(--nl-text-muted)" }}>{i.who}</div>}</td>
                    <td className="py-2 pr-2 whitespace-nowrap">{dm(i.due)}{i.ownDate && <span title="Its own date, not counted from the build" style={{ color: "var(--nl-text-muted)" }}> *</span>}</td>
                    <td className="py-2">
                      <label className="inline-flex items-center gap-2" style={{ cursor: canEdit ? "pointer" : undefined }}>
                        {canEdit && <input type="checkbox" checked={!!i.doneAt} onChange={e => void send(`${base}/${i.id}`, "PUT", { done: e.target.checked })} aria-label={`${i.title} done`} />}
                        <Chip tone={i.status.tone ?? undefined}>{i.status.label}</Chip>
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs m-0 mt-3" style={{ color: "var(--nl-text-muted)" }}>
          {list?.build ? `Dates count back from the build (${dm(list.build)}).` : "Dates count back from the build: add the build date to see them."}
        </p>
      </Panel>
      {editing && <EditItem item={editing === "new" ? null : editing} who={who} onClose={() => setEditing(null)}
        onSave={async b => (await send(editing === "new" ? base : `${base}/${editing.id}`, editing === "new" ? "POST" : "PUT", b)) && setEditing(null)}
        onDelete={editing !== "new" ? async () => (await send(`${base}/${editing.id}`, "DELETE")) && setEditing(null) : undefined} />}
      {picking && list && (
        <Modal title="Add from a template" onClose={() => setPicking(false)}>
          <div className="nl-scope flex flex-col gap-2">
            <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>Adds the template&apos;s items that aren&apos;t on this checklist yet.</p>
            {list.templates.map(t => <Button key={t.id} kind="outline" onClick={async () => { if (await send(base, "POST", { templateId: t.id })) setPicking(false); }}>{t.name}</Button>)}
            {!list.templates.length && <p className="text-sm m-0">No templates yet. Add one in Events › Set up.</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}

function EditItem({ item, who, onClose, onSave, onDelete }: { item: Item | null; who: string[]; onClose: () => void; onSave: (b: Record<string, unknown>) => Promise<unknown>; onDelete?: () => Promise<unknown> }) {
  const [f, setF] = useState({ title: item?.title ?? "", weeks: String(item?.weeks ?? 4), who: item?.who ?? "", dueDate: item?.ownDate && item.due ? item.due.slice(0, 10) : "" });
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await onSave({ title: f.title, weeks: Number(f.weeks), who: f.who, dueDate: f.dueDate || null });
    setBusy(false);
  }
  return (
    <Modal title={item ? "Checklist item" : "Add a checklist item"} onClose={onClose}>
      <form onSubmit={save} className="nl-scope flex flex-col gap-3">
        <label className="flex flex-col text-xs gap-1">What needs doing<input style={inputStyle} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} required /></label>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">Weeks before the build<input type="number" min={0} max={104} style={inputStyle} value={f.weeks} onChange={e => setF({ ...f, weeks: e.target.value })} /></label>
          <label className="flex flex-col text-xs gap-1">Who
            <input list="checklist-who" style={inputStyle} value={f.who} onChange={e => setF({ ...f, who: e.target.value })} placeholder="A role or a name" />
            <datalist id="checklist-who">{who.map(w => <option key={w} value={w} />)}</datalist>
          </label>
        </div>
        <label className="flex flex-col text-xs gap-1">Its own date (leave empty to count back from the build)<input type="date" style={inputStyle} value={f.dueDate} onChange={e => setF({ ...f, dueDate: e.target.value })} /></label>
        <div className="flex gap-2 justify-end">
          {onDelete && <Button kind="outline" onClick={() => void onDelete()}>Remove</Button>}
          <Button kind="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}
