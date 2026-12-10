"use client";

// Recruitment settings (build plan stage 1, 10 Dec 2026): each company's named approvers (Toby, 10 Dec:
// any one of them approves jobs and offers; admins only while none are named), which Hub company it
// is, and the advert templates a new job can start from.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { RecSettings } from "@/lib/recruitment";
import { Btn, Panel, field, fieldStyle, muted } from "../recUi";

type Tpl = { id: number | null; name: string; body: string; code: string };

export default function RecSettingsView({ data: d }: { data: RecSettings }) {
  const router = useRouter();
  const [companies, setCompanies] = useState(d.companies.map(c => ({ id: c.id, entityId: c.entityId, approverIds: c.approverIds })));
  const [busy, setBusy] = useState(false);
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const dirty = JSON.stringify(companies) !== JSON.stringify(d.companies.map(c => ({ id: c.id, entityId: c.entityId, approverIds: c.approverIds })));

  const send = async (url: string, method: string, body?: unknown) => {
    setBusy(true);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const res = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { await alertDialog(res.error ?? "That didn't save."); return false; }
    router.refresh();
    return true;
  };
  const setCo = (id: number, p: Partial<(typeof companies)[number]>) => setCompanies(cs => cs.map(c => (c.id === id ? { ...c, ...p } : c)));
  const saveTpl = async () => {
    if (!tpl) return;
    if (await send(tpl.id ? `/api/recruitment/templates/${tpl.id}` : "/api/recruitment/templates", tpl.id ? "PUT" : "POST", { name: tpl.name, body: tpl.body, company: tpl.code || null })) setTpl(null);
  };

  return (
    <div className="space-y-5">
      <Panel title="Approvers" note={d.admin ? "A director approves every new job before it's posted, and every offer. Name one or more people per company; any one of them can approve." : "Admins name the approvers."}>
        <div className="space-y-4 mt-2">
          {d.companies.map(c => {
            const row = companies.find(x => x.id === c.id)!;
            return (
              <div key={c.id} className="space-y-2">
                <h3 className="text-sm font-bold text-white m-0">{c.name}</h3>
                {d.admin ? (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {row.approverIds.map(id => (
                        <span key={id} className="text-xs px-2 py-1 inline-flex items-center gap-1" style={{ background: "rgba(201,210,240,0.12)", color: "#fff" }}>
                          {d.users.find(u => u.id === id)?.name ?? `User ${id}`}
                          <button type="button" aria-label={`Remove ${d.users.find(u => u.id === id)?.name ?? "approver"}`} className="px-1" style={{ color: "#FFB4A8" }} onClick={() => setCo(c.id, { approverIds: row.approverIds.filter(x => x !== id) })}>×</button>
                        </span>
                      ))}
                      {!row.approverIds.length && <span className="text-xs" style={muted}>None yet: admins approve until someone is named.</span>}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <select aria-label={`Add an approver for ${c.name}`} className={field} style={fieldStyle} value="" onChange={e => e.target.value && setCo(c.id, { approverIds: [...row.approverIds, Number(e.target.value)] })}>
                        <option value="">Add an approver…</option>
                        {d.users.filter(u => !row.approverIds.includes(u.id)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                      <select aria-label={`Hub company for ${c.name}`} className={field} style={fieldStyle} value={row.entityId ?? ""} onChange={e => setCo(c.id, { entityId: e.target.value ? Number(e.target.value) : null })}>
                        <option value="">Hub company: not linked</option>
                        {(d.entities ?? []).map(e => <option key={e.id} value={e.id}>Hub company: {e.name}</option>)}
                      </select>
                    </div>
                  </>
                ) : <p className="text-sm m-0" style={muted}>{c.approvers.length ? c.approvers.join(", ") : "None named yet (admins approve)."}</p>}
              </div>
            );
          })}
          {d.admin && <p className="text-xs m-0" style={muted}>The Hub company decides who sees each company&apos;s jobs: someone limited to some companies sees only those.</p>}
          {d.admin && <Btn kind="primary" onClick={() => send("/api/recruitment/settings", "PUT", { companies })} disabled={busy || !dirty}>{dirty ? "Save approvers" : "Saved"}</Btn>}
        </div>
      </Panel>

      <Panel title="Advert templates" note="A new job's advert can start from one of these. Changing a template doesn't change jobs already written."
        actions={!tpl ? <Btn onClick={() => setTpl({ id: null, name: "", body: "", code: "" })}>+ New template</Btn> : undefined}>
        {tpl && (
          <div className="space-y-2 my-3 p-3 rounded border" style={{ borderColor: "var(--psg-card-border)" }}>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-xs" style={muted}>Name<input className={`${field} mt-1`} style={fieldStyle} value={tpl.name} maxLength={80} onChange={e => setTpl({ ...tpl, name: e.target.value })} placeholder="e.g. Scenic artist" /></label>
              <label className="block text-xs" style={muted}>For<select className={`${field} mt-1`} style={fieldStyle} value={tpl.code} onChange={e => setTpl({ ...tpl, code: e.target.value })}>
                <option value="">Both companies</option>{d.companies.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select></label>
            </div>
            <label className="block text-xs" style={muted}>Advert<textarea className={`${field} mt-1 min-h-[180px]`} style={fieldStyle} value={tpl.body} maxLength={20000} onChange={e => setTpl({ ...tpl, body: e.target.value })} /></label>
            <div className="flex gap-2"><Btn kind="primary" onClick={saveTpl} disabled={busy || !tpl.name.trim() || !tpl.body.trim()}>Save template</Btn><Btn onClick={() => setTpl(null)}>Cancel</Btn></div>
          </div>
        )}
        {d.templates.length ? (
          <ul className="m-0 p-0 list-none divide-y">
            {d.templates.map(t => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)" }}>
                <div><div className="text-sm font-semibold text-white">{t.name}</div><div className="text-xs" style={muted}>{t.code ? d.companies.find(c => c.code === t.code)?.name ?? t.code : "Both companies"}</div></div>
                <div className="flex gap-2">
                  <Btn onClick={() => setTpl({ id: t.id, name: t.name, body: t.body, code: t.code ?? "" })}>Edit</Btn>
                  <Btn onClick={async () => { if (await confirmDialog(`Delete the template "${t.name}"? Jobs already written keep their advert.`, { confirmLabel: "Delete", danger: true })) send(`/api/recruitment/templates/${t.id}`, "DELETE"); }}>Delete</Btn>
                </div>
              </li>
            ))}
          </ul>
        ) : !tpl && <p className="text-sm m-0" style={muted}>No templates yet.</p>}
      </Panel>
    </div>
  );
}
