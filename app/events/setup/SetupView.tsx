"use client";

// Events › Set up (stage 1.5): checklist templates. An event starts from the template for its type, or the
// one for any type. Changing a template doesn't change checklists already on events.
import { useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { EVENT_TYPES, checklistWhen, type ChecklistTemplateItem } from "@/lib/eventsCore";
import { inputStyle } from "../eventUi";

type Template = { id: number; name: string; eventType: string | null; items: ChecklistTemplateItem[]; updatedAt: string };
export type Templates = { templates: Template[]; canEdit: boolean };

const typeLabel = (k: string | null) => (k ? EVENT_TYPES.find(t => t.key === k)?.label ?? k : "Any type");

export default function SetupView({ templates: initial }: { templates: Templates }) {
  const [list, setList] = useState(initial.templates);
  const [editing, setEditing] = useState<Template | "new" | null>(null);
  const canEdit = initial.canEdit;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Link href="/events" className="nl-focus text-sm" style={{ color: "var(--nl-text-muted)" }}>← Events</Link>
        <h1 className="m-0" style={{ fontSize: 28, fontWeight: 800 }}>Events set up</h1>
        <p className="m-0 text-sm" style={{ color: "var(--nl-text-muted)" }}>Set up once; every event follows it.</p>
      </div>
      <Panel title="Checklist templates">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <p className="m-0 text-sm" style={{ color: "var(--nl-text-muted)" }}>A new event starts its countdown checklist from the template for its type, or the one for any type. Copying an event brings its own checklist instead.</p>
          {canEdit && <div className="ml-auto"><Button icon={Plus} onClick={() => setEditing("new")}>New template</Button></div>}
        </div>
        {!list.length && <p className="text-sm m-0">No templates yet.</p>}
        <div className="flex flex-col">
          {list.map(t => (
            <div key={t.id} className="flex flex-wrap items-center gap-3 py-2" style={{ borderTop: "1px solid var(--nl-border)" }}>
              <span className="font-semibold">{t.name}</span>
              <Chip>{typeLabel(t.eventType)}</Chip>
              <span className="text-sm" style={{ color: "var(--nl-text-muted)" }}>{t.items.length} item{t.items.length === 1 ? "" : "s"}{t.items.length ? `, from ${checklistWhen(t.items[0].weeks)} out` : ""}</span>
              <span className="ml-auto"><Button kind="outline" onClick={() => setEditing(t)}>{canEdit ? "Edit" : "View"}</Button></span>
            </div>
          ))}
        </div>
      </Panel>
      {editing && <EditTemplate t={editing === "new" ? null : editing} canEdit={canEdit} onClose={() => setEditing(null)}
        onSaved={t => { setList(l => (l.some(x => x.id === t.id) ? l.map(x => (x.id === t.id ? t : x)) : [...l, t]).sort((a, b) => a.name.localeCompare(b.name))); setEditing(null); }}
        onDeleted={id => { setList(l => l.filter(x => x.id !== id)); setEditing(null); }} />}
    </div>
  );
}

type Row = { weeks: string; title: string; who: string };

function EditTemplate({ t, canEdit, onClose, onSaved, onDeleted }: { t: Template | null; canEdit: boolean; onClose: () => void; onSaved: (t: Template) => void; onDeleted: (id: number) => void }) {
  const [name, setName] = useState(t?.name ?? "");
  const [eventType, setEventType] = useState(t?.eventType ?? "");
  const [rows, setRows] = useState<Row[]>(t?.items.length ? t.items.map(i => ({ weeks: String(i.weeks), title: i.title, who: i.who ?? "" })) : [{ weeks: "8", title: "", who: "" }]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (n: number, p: Partial<Row>) => setRows(r => r.map((x, i) => (i === n ? { ...x, ...p } : x)));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await fetch(t ? `/api/event-records/templates/${t.id}` : "/api/event-records/templates", { method: t ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, eventType: eventType || null, items: rows.filter(x => x.title.trim()).map(x => ({ weeks: Number(x.weeks), title: x.title, who: x.who })) }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? "That didn't save");
    onSaved(d);
  }
  async function remove() {
    if (!t || !confirm(`Remove ${t.name}? Checklists already made from it stay as they are.`)) return;
    const r = await fetch(`/api/event-records/templates/${t.id}`, { method: "DELETE" });
    if (r.ok) onDeleted(t.id); else setError("Couldn't remove it");
  }
  return (
    <Modal title={t ? t.name : "New template"} onClose={onClose}>
      <form onSubmit={save} className="nl-scope flex flex-col gap-3">
        <fieldset disabled={!canEdit} className="flex flex-col gap-3" style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="grid gap-2" style={{ gridTemplateColumns: "2fr 1fr" }}>
            <label className="flex flex-col text-xs gap-1">Name<input style={inputStyle} value={name} onChange={e => setName(e.target.value)} required /></label>
            <label className="flex flex-col text-xs gap-1">For
              <select style={inputStyle} value={eventType} onChange={e => setEventType(e.target.value)}>
                <option value="">Any type</option>
                {EVENT_TYPES.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}
              </select>
            </label>
          </div>
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left"><th className="font-normal pb-1" style={{ width: 68 }}>Weeks out</th><th className="font-normal pb-1">Item</th><th className="font-normal pb-1" style={{ width: 120 }}>Who</th><th style={{ width: 32 }} /></tr></thead>
            <tbody>
              {rows.map((x, n) => (
                <tr key={n}>
                  <td className="pr-2 pb-1"><input type="number" min={0} max={104} aria-label="Weeks before the build" style={inputStyle} value={x.weeks} onChange={e => set(n, { weeks: e.target.value })} /></td>
                  <td className="pr-2 pb-1"><input aria-label="Item" style={inputStyle} value={x.title} onChange={e => set(n, { title: e.target.value })} /></td>
                  <td className="pr-2 pb-1"><input aria-label="Who" list="tpl-who" style={inputStyle} value={x.who} onChange={e => set(n, { who: e.target.value })} /></td>
                  <td className="pb-1">{canEdit && <button type="button" className="nl-focus" aria-label="Remove this item" onClick={() => setRows(r => r.filter((_, i) => i !== n))} style={{ background: "none", border: 0, color: "var(--nl-text-muted)", cursor: "pointer" }}><Trash2 size={15} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="tpl-who">{["Events lead", "PM", "Site manager", "Head of H&S", "Finance"].map(w => <option key={w} value={w} />)}</datalist>
          {canEdit && <div><Button kind="outline" icon={Plus} onClick={() => setRows(r => [...r, { weeks: "4", title: "", who: "" }])}>Add a line</Button></div>}
          <p className="text-xs m-0" style={{ color: "var(--nl-text-muted)" }}>Weeks out count back from the build. &quot;Events lead&quot; and team roles fill in with the person on each event.</p>
        </fieldset>
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        <div className="flex gap-2 justify-end">
          {canEdit && t && <Button kind="outline" onClick={() => void remove()}>Remove template</Button>}
          <Button kind="outline" onClick={onClose}>{canEdit ? "Cancel" : "Close"}</Button>
          {canEdit && <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save template"}</Button>}
        </div>
      </form>
    </Modal>
  );
}
