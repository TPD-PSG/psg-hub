"use client";

// Offers and onboarding (build plan stage 5, 10 Dec 2026): each company's offer letter and contract
// summary templates, and the policies a new starter reads and signs on their form. Admins change them.
import { useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { RecDocSettings } from "@/lib/recruitmentOffers";
import { Btn, Panel, field, fieldStyle, muted } from "../recUi";

type T = RecDocSettings["templates"][number];
type P = RecDocSettings["policies"][number];

export default function DocTemplatesPanel({ admin }: { admin: boolean }) {
  const [d, setD] = useState<RecDocSettings | null>(null);
  const [tpl, setTpl] = useState<Partial<T> | null>(null);
  const [pol, setPol] = useState<Partial<P> | null>(null);
  const [busy, setBusy] = useState(false);
  const get = () => fetch("/api/recruitment/doc-settings", { cache: "no-store" }).then(r => (r.ok ? (r.json() as Promise<RecDocSettings>) : null)).catch(() => null);
  useEffect(() => { let on = true; get().then(x => { if (on && x) setD(x); }); return () => { on = false; }; }, []);
  const send = async (b: Record<string, unknown>) => {
    setBusy(true);
    const r = await fetch("/api/recruitment/doc-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { await alertDialog(x.error ?? "That didn't work."); return false; }
    const n = await get(); if (n) setD(n);
    return true;
  };
  if (!d) return null;
  return (
    <>
      <Panel title="Offer letters and contracts" note="Offers start from these. {first_name}, {name}, {job_title}, {company}, {salary}, {hours}, {start_date}, {probation}, {location} and {employment_type} fill in from the offer. Replace the [square brackets] with your own wording: an offer can't be saved while any are left."
        actions={admin && !tpl ? <Btn onClick={() => setTpl({ companyId: d.companies[0]?.id, kind: "offer", name: "", body: "" })}>+ Add a template</Btn> : undefined}>
        {tpl && (
          <div className="space-y-2 mb-3">
            <div className="grid gap-2 sm:grid-cols-3">
              {!tpl.id && <select aria-label="Company" className={field} style={fieldStyle} value={tpl.companyId} onChange={e => setTpl({ ...tpl, companyId: Number(e.target.value) })}>{d.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
              {!tpl.id && <select aria-label="Kind" className={field} style={fieldStyle} value={tpl.kind} onChange={e => setTpl({ ...tpl, kind: e.target.value })}><option value="offer">Offer letter</option><option value="contract">Contract summary</option></select>}
              <input aria-label="Name" placeholder="Name" className={field} style={fieldStyle} value={tpl.name ?? ""} maxLength={120} onChange={e => setTpl({ ...tpl, name: e.target.value })} />
            </div>
            <textarea aria-label="Wording" className={field} style={{ ...fieldStyle, minHeight: 260 }} value={tpl.body ?? ""} onChange={e => setTpl({ ...tpl, body: e.target.value })} />
            <div className="flex gap-2"><Btn kind="primary" disabled={busy} onClick={async () => { if (await send({ what: "template", ...tpl })) setTpl(null); }}>Save</Btn><Btn onClick={() => setTpl(null)}>Cancel</Btn></div>
          </div>
        )}
        <ul className="m-0 p-0 list-none text-sm space-y-1">
          {d.templates.map(t => (
            <li key={t.id} className="flex flex-wrap items-center gap-2">
              <span className="text-white">{t.company} · {t.kind === "contract" ? "Contract" : "Offer"}: {t.name}</span>
              {/\[[^\]\n]{2,80}\]/.test(t.body) && <span className="text-xs" style={{ color: "#F2C46B" }}>has [square brackets] to replace</span>}
              {admin && <><button type="button" className="ml-auto bg-transparent border-0 text-xs" style={{ color: "#C9D2F0" }} onClick={() => setTpl(t)}>Change</button>
                <button type="button" className="bg-transparent border-0 text-xs" style={{ color: "#FFB4A8" }} onClick={async () => { if (await confirmDialog(`Delete ${t.name} (${t.company})?`, { confirmLabel: "Delete", danger: true })) send({ what: "template", id: t.id, delete: true }); }}>Delete</button></>}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Policies new starters sign" note="Shown on the new starter form; they tick each one and sign with their name. Changing a policy's wording makes a new version, and the staff file records which version each person signed."
        actions={admin && !pol ? <Btn onClick={() => setPol({ companyId: d.companies[0]?.id, title: "", body: "", active: true })}>+ Add a policy</Btn> : undefined}>
        {pol && (
          <div className="space-y-2 mb-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {!pol.id && <select aria-label="Company" className={field} style={fieldStyle} value={pol.companyId} onChange={e => setPol({ ...pol, companyId: Number(e.target.value) })}>{d.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
              <input aria-label="Title" placeholder="e.g. Health and safety policy" className={field} style={fieldStyle} value={pol.title ?? ""} maxLength={160} onChange={e => setPol({ ...pol, title: e.target.value })} />
            </div>
            <textarea aria-label="Wording" placeholder="The policy's wording (paste it in)" className={field} style={{ ...fieldStyle, minHeight: 220 }} value={pol.body ?? ""} onChange={e => setPol({ ...pol, body: e.target.value })} />
            {pol.id && <label className="text-xs text-white flex items-center gap-1"><input type="checkbox" checked={pol.active !== false} onChange={e => setPol({ ...pol, active: e.target.checked })} /> New starters sign this</label>}
            <div className="flex gap-2"><Btn kind="primary" disabled={busy} onClick={async () => { if (await send({ what: "policy", ...pol })) setPol(null); }}>Save</Btn><Btn onClick={() => setPol(null)}>Cancel</Btn></div>
          </div>
        )}
        {d.policies.length ? (
          <ul className="m-0 p-0 list-none text-sm space-y-1">
            {d.policies.map(p => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <span className={p.active ? "text-white" : ""} style={p.active ? undefined : muted}>{p.company} · {p.title} <span className="text-xs" style={muted}>version {p.version}{p.active ? "" : ", not asked for"}</span></span>
                {admin && <><button type="button" className="ml-auto bg-transparent border-0 text-xs" style={{ color: "#C9D2F0" }} onClick={() => setPol(p)}>Change</button>
                  <button type="button" className="bg-transparent border-0 text-xs" style={{ color: "#FFB4A8" }} onClick={async () => { if (await confirmDialog(`Delete ${p.title} (${p.company})? Signatures already in staff files are kept.`, { confirmLabel: "Delete", danger: true })) send({ what: "policy", id: p.id, delete: true }); }}>Delete</button></>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm m-0" style={muted}>None yet. Add each company&apos;s policies (health and safety, IT, conduct…) for new starters to read and sign.</p>}
      </Panel>
    </>
  );
}
