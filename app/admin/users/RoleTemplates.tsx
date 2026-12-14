"use client";
// Role templates (14 Dec 2026): start a login from a saved set of ticks, or save the ticks you've
// just made for next time. Applying fills in the form only; nothing is saved until the form is.
import { useEffect, useState } from "react";
import { applyTemplate, type RoleTemplate } from "@/lib/roleTemplatesCore";
import { confirmDialog } from "@/components/Dialogs";

const muted = { color: "var(--psg-muted)" } as const;
const inp = "rounded px-2 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const ROLE_LABEL: Record<string, string> = { member: "Staff", client: "Clients", freelancer: "Freelancers" };

export default function RoleTemplates<P extends { modules: string[]; allProductions: boolean }>({ role, perms, onApply }: { role: string; perms: P; onApply: (role: string, perms: P) => void }) {
  const [list, setList] = useState<RoleTemplate[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null); // the name being typed
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/admin/role-templates").then(r => (r.ok ? r.json() : null)).then(j => setList(j?.templates ?? [])).catch(() => setList([])); }, []);
  if (!list) return null;
  const pick = (id: string) => {
    const t = list.find(x => x.id === id);
    if (!t) return;
    onApply(t.role, applyTemplate(perms, t));
    setMsg(`Filled in from “${t.name}”: check the ticks, then save.`);
  };
  async function save() {
    if (!saving?.trim()) return;
    const r = await fetch("/api/admin/role-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: saving, role, perms }) });
    const j = await r.json().catch(() => null);
    if (!r.ok) { setMsg(j?.error ?? "Couldn't save the template"); return; }
    setList(j.templates); setSaving(null); setMsg(`Saved “${j.template.name}”.`);
  }
  async function remove(t: RoleTemplate) {
    if (!(await confirmDialog(`Remove the template “${t.name}”? People already set up from it keep their access.`))) return;
    const r = await fetch(`/api/admin/role-templates?id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
    if (r.ok) { setList((await r.json()).templates); setMsg(`Removed “${t.name}”.`); }
  }
  const groups = ["freelancer", "client", "member"].map(r => ({ r, items: list.filter(t => t.role === r) })).filter(g => g.items.length);
  const mine = list.filter(t => !t.builtIn);
  return (
    <div className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs font-semibold uppercase tracking-widest" style={muted} htmlFor="role-template">Start from a template</label>
        <select id="role-template" className={inp} style={inpStyle} value="" onChange={e => pick(e.target.value)}>
          <option value="">Choose…</option>
          {groups.map(g => <optgroup key={g.r} label={ROLE_LABEL[g.r]}>{g.items.map(t => <option key={t.id} value={t.id}>{t.name}{t.note ? ` · ${t.note}` : ""}</option>)}</optgroup>)}
        </select>
        {role !== "admin" && saving == null && <button type="button" onClick={() => { setSaving(""); setMsg(""); }} className="text-xs text-blue-400 hover:text-blue-300">Save these ticks as a template</button>}
      </div>
      {saving != null && (
        <div className="flex flex-wrap items-center gap-2">
          <input autoFocus aria-label="Template name" className={inp} style={inpStyle} maxLength={60} placeholder={`e.g. ${role === "freelancer" ? "Freelancer: LX crew" : role === "client" ? "Client: GM with schedules" : "Staff: workshop"}`} value={saving} onChange={e => setSaving(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void save(); } }} />
          <button type="button" onClick={() => void save()} disabled={!saving.trim()} className="text-xs px-2 py-1 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Save template</button>
          <button type="button" onClick={() => setSaving(null)} className="text-xs" style={muted}>Cancel</button>
          <span className="text-[11px]" style={muted}>For {ROLE_LABEL[role]?.toLowerCase() ?? role}. Same name replaces it.</span>
        </div>
      )}
      {mine.length > 0 && (
        <p className="text-[11px] m-0" style={muted}>Your templates: {mine.map((t, i) => <span key={t.id}>{i ? ", " : ""}{t.name} <button type="button" onClick={() => void remove(t)} aria-label={`Remove ${t.name}`} className="text-red-400 hover:text-red-300">×</button></span>)}</p>
      )}
      {msg && <p role="status" className="text-xs m-0 text-white/80">{msg}</p>}
    </div>
  );
}
