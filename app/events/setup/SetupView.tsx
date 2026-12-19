"use client";

// Events › Set up (stages 1.5a–b, mock-up "Types, access and alerts"): checklist templates; sections per event
// type (defaults; any event can switch one on or off); who sees what in an event; the yearly revenue target;
// the PSG Event T&Cs and PSG's cover (stage 2.5).
// Changing a template doesn't change checklists already on events.
import { useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { Button, Chip, Panel, Segmented } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { BUILT_SECTIONS, EVENT_GROUPS, EVENT_TYPES, EVENTS_ROLES, checklistWhen, type ChecklistTemplateItem } from "@/lib/eventsCore";
import { inputStyle } from "../eventUi";
import Terms from "./Terms";

type Template = { id: number; name: string; eventType: string | null; items: ChecklistTemplateItem[]; updatedAt: string };
export type Templates = { templates: Template[]; canEdit: boolean };
export type Settings = {
  typeSections: Record<string, Record<string, boolean>>; roleSections: Record<string, string[]>; targets: Record<string, number>;
  canEditTypes: boolean; canEditAccess: boolean;
};
type Tab = "templates" | "types" | "access" | "target" | "terms";

const typeLabel = (k: string | null) => (k ? EVENT_TYPES.find(t => t.key === k)?.label ?? k : "Any type");

export default function SetupView({ templates: initial, settings: initialSettings, tab: firstTab }: { templates: Templates; settings: Settings; tab?: string }) {
  const [tab, setTab] = useState<Tab>((["templates", "types", "access", "target", "terms"] as const).find(t => t === firstTab) ?? "templates");
  const [settings, setSettings] = useState(initialSettings);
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
      <Segmented label="Set up" value={tab} onChange={setTab} options={[{ value: "templates", label: "Checklist templates" }, { value: "types", label: "Event types and sections" }, { value: "access", label: "Who sees what" }, { value: "target", label: "Target" }, { value: "terms", label: "T&Cs and insurance" }]} />
      {tab === "types" && <TypeSections settings={settings} onSaved={setSettings} />}
      {tab === "access" && <Access settings={settings} onSaved={setSettings} />}
      {tab === "target" && <Target settings={settings} onSaved={setSettings} />}
      {tab === "terms" && <Terms />}
      {tab === "templates" && <Panel title="Checklist templates">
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
      </Panel>}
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

// ── Settings tabs (stage 1.5b) ──────────────────────────────────────────────────

async function saveSettings(body: unknown): Promise<Settings | string> {
  const r = await fetch("/api/event-records/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  return r.ok ? (d as Settings) : (d.error ?? "That didn't save");
}

const cell = { textAlign: "center" as const, padding: "6px 4px" };
const coming = (k: string) => !BUILT_SECTIONS.has(k);

/** A grid of tick boxes, grouped like the event's left panel. */
function Grid({ cols, rows, isOn, locked, onToggle, disabled }: {
  cols: { key: string; label: string }[]; rows: string[]; isOn: (row: string, col: string) => boolean; locked?: (row: string, col: string) => boolean;
  onToggle: (row: string, col: string) => void; disabled: boolean;
}) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
        <thead><tr className="nl-caps text-left"><th className="font-normal py-1">Section</th>{cols.map(c => <th key={c.key} className="font-normal py-1" style={{ textAlign: "center" }}>{c.label}</th>)}</tr></thead>
        <tbody>
          {EVENT_GROUPS.map(g => {
            const secs = g.sections.filter(s => rows.includes(s.key));
            if (!secs.length) return null;
            return [
              <tr key={g.label}><td colSpan={cols.length + 1} className="nl-caps pt-3 pb-1" style={{ color: "var(--nl-text-muted)" }}>{g.label}</td></tr>,
              ...secs.map(s => (
                <tr key={s.key} style={{ borderTop: "1px solid var(--nl-border)" }}>
                  <td className="py-1.5 pr-2">{s.label}{coming(s.key) && <span className="text-xs" style={{ color: "var(--nl-text-muted)" }}> · coming</span>}</td>
                  {cols.map(c => {
                    const lock = locked?.(s.key, c.key) ?? false;
                    return <td key={c.key} style={cell}><input type="checkbox" aria-label={`${s.label}: ${c.label}`} checked={isOn(s.key, c.key)} disabled={disabled || lock} onChange={() => onToggle(s.key, c.key)} /></td>;
                  })}
                </tr>
              )),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

function SaveBar({ dirty, busy, error, onSave, onReset, note }: { dirty: boolean; busy: boolean; error: string; onSave: () => void; onReset: () => void; note: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 mt-3">
      <p className="text-xs m-0" style={{ color: "var(--nl-text-muted)" }}>{note}</p>
      {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
      {dirty && <span className="ml-auto flex gap-2"><Button kind="outline" onClick={onReset}>Undo changes</Button><Button onClick={onSave} disabled={busy}>{busy ? "Saving…" : "Save"}</Button></span>}
    </div>
  );
}

function TypeSections({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const [grid, setGrid] = useState(settings.typeSections);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(grid) !== JSON.stringify(settings.typeSections);
  return (
    <Panel title="Sections per event type">
      <Grid cols={EVENT_TYPES.map(t => ({ key: t.key, label: t.label.replace(/ (festival|dinner|stand|event)$/i, "") }))} rows={Object.keys(grid)} disabled={!settings.canEditTypes}
        isOn={(k, t) => !!grid[k]?.[t]} onToggle={(k, t) => setGrid(g => ({ ...g, [k]: { ...g[k], [t]: !g[k]?.[t] } }))} />
      <SaveBar dirty={dirty} busy={busy} error={error} onReset={() => setGrid(settings.typeSections)}
        note={settings.canEditTypes ? "Defaults per type. Any event can switch a section on or off." : "Defaults per type. An events lead or a director can change them."}
        onSave={async () => { setBusy(true); setError(""); const r = await saveSettings({ typeSections: grid }); setBusy(false); if (typeof r === "string") setError(r); else { onSaved(r); setGrid(r.typeSections); } }} />
    </Panel>
  );
}

function Access({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const [roles, setRoles] = useState(settings.roleSections);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(roles) !== JSON.stringify(settings.roleSections);
  const keys = EVENT_GROUPS.flatMap(g => g.sections.map(s => s.key));
  return (
    <Panel title="Who sees what">
      <Grid cols={EVENTS_ROLES.map(r => ({ key: r.key, label: r.label === "Production manager" ? "PM" : r.label }))} rows={keys} disabled={!settings.canEditAccess}
        isOn={(k, r) => (roles[r] ?? []).includes(k)} locked={(_k, r) => r === "director"}
        onToggle={(k, r) => setRoles(x => ({ ...x, [r]: (x[r] ?? []).includes(k) ? x[r].filter(y => y !== k) : [...(x[r] ?? []), k] }))} />
      <SaveBar dirty={dirty} busy={busy} error={error} onReset={() => setRoles(settings.roleSections)}
        note={`Directors always see everything. Crew see only what's ticked for crew, on events they're booked on. Clients will see only their own login (with Client view).${settings.canEditAccess ? "" : " A director can change these."}`}
        onSave={async () => { setBusy(true); setError(""); const r = await saveSettings({ roleSections: roles }); setBusy(false); if (typeof r === "string") setError(r); else { onSaved(r); setRoles(r.roleSections); } }} />
    </Panel>
  );
}

function Target({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const thisYear = new Date().getFullYear();
  const years = [...new Set([thisYear, thisYear + 1, ...Object.keys(settings.targets).map(Number)])].sort();
  const [year, setYear] = useState(String(thisYear + 1));
  const [amount, setAmount] = useState(settings.targets[String(thisYear + 1)] ? String(settings.targets[String(thisYear + 1)]) : "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  return (
    <Panel title="Events revenue target">
      <p className="text-sm m-0 mb-3" style={{ color: "var(--nl-text-muted)" }}>The events team&apos;s own target for the year, across every event type. All events, Home and BD show revenue against it.</p>
      <div className="flex flex-col gap-1 mb-3">
        {years.map(y => <div key={y} className="text-sm"><b>{y}</b>: {settings.targets[String(y)] ? `£${settings.targets[String(y)].toLocaleString("en-GB")}` : "no target yet"}</div>)}
      </div>
      {settings.canEditAccess ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={async e => {
          e.preventDefault(); setBusy(true); setMsg("");
          const r = await saveSettings({ target: { year: Number(year), amount: amount === "" ? null : Number(amount) } });
          setBusy(false);
          if (typeof r === "string") setMsg(r); else { onSaved(r); setMsg("Saved"); }
        }}>
          <label className="flex flex-col text-xs gap-1">Year<input type="number" style={{ ...inputStyle, width: 100 }} value={year} onChange={e => { setYear(e.target.value); setAmount(settings.targets[e.target.value] ? String(settings.targets[e.target.value]) : ""); }} /></label>
          <label className="flex flex-col text-xs gap-1">Target (£, leave empty for none)<input type="number" min={0} step={1000} style={{ ...inputStyle, width: 180 }} value={amount} onChange={e => setAmount(e.target.value)} /></label>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save target"}</Button>
          {msg && <span className="text-sm" role="status">{msg}</span>}
        </form>
      ) : <p className="text-xs m-0" style={{ color: "var(--nl-text-muted)" }}>A director sets the target.</p>}
    </Panel>
  );
}
