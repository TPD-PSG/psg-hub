"use client";
// Marketing › Brands, budgets & approvers (6 Dec 2026): how the bot writes for each brand, where it
// posts, what it may spend each month and who signs off. Admins change these; everyone with
// Marketing can see them. Ad spend from Sage arrives in phase 2.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import ChannelConnect from "./ChannelConnect";
import { fmtMoney } from "@/lib/format";
import { CHANNELS } from "@/lib/marketingCore";
import { card, inp, inpStyle, muted, type Brand, type Settings } from "./marketingTypes";

type Form = { id?: number; name: string; color: string; voice: string; guidance: string; entityId: string; accountsFromId: string; channels: string[]; approverIds: number[]; active: boolean; isApp: boolean; appKey: string };
const blank: Form = { name: "", color: "#93c5fd", voice: "", guidance: "", entityId: "", accountsFromId: "", channels: [], approverIds: [], active: true, isApp: false, appKey: "" };
const monthKey = (offset: number) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const monthName = (k: string) => new Date(`${k}-01T12:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

const RULES: { key: keyof Settings | null; label: string }[] = [
  { key: null, label: "Nothing posts without batch approval" },
  { key: "pauseMissedAds", label: "Pause ads that miss target for 7 days" },
  { key: null, label: "Only use images marked “cleared”" },
  { key: "creditDesigner", label: "Always credit the designer on show images" },
  { key: "stopAtCap", label: "Stop all spend at the monthly cap" },
  { key: "emailBatch", label: "Email the batch for approval every Friday" },
];

export default function BrandsTab({ admin }: { admin: boolean }) {
  const [brands, setBrands] = useState<Brand[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [staff, setStaff] = useState<{ id: number; name: string }[]>([]);
  const [entities, setEntities] = useState<{ id: number; name: string }[]>([]);
  const [budget, setBudget] = useState<{ brand: Brand; month: string; cap: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [b, s] = await Promise.all([fetch("/api/marketing/brands").then(r => (r.ok ? r.json() : null)), fetch("/api/marketing/settings").then(r => (r.ok ? r.json() : null))]);
    if (b?.brands) setBrands(b.brands);
    if (s) setSettings(s);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server when the filters change
  useEffect(() => { load(); }, [load]);
  // Back from connecting LinkedIn / Facebook: say how it went, then tidy the address
  useEffect(() => {
    const u = new URL(window.location.href);
    const msg = u.searchParams.get("connect");
    if (!msg) return;
    u.searchParams.delete("connect");
    window.history.replaceState(null, "", u.pathname + u.search);
    alertDialog(msg);
  }, []);
  useEffect(() => {
    if (!admin) return;
    fetch("/api/users?staff=1").then(r => (r.ok ? r.json() : [])).then(x => { if (Array.isArray(x)) setStaff(x); }).catch(() => {});
    fetch("/api/entities").then(r => (r.ok ? r.json() : [])).then(x => { if (Array.isArray(x)) setEntities(x); }).catch(() => {});
  }, [admin]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    const body = { ...form, entityId: form.entityId ? Number(form.entityId) : null, accountsFromId: form.accountsFromId ? Number(form.accountsFromId) : null };
    const r = await fetch(form.id ? `/api/marketing/brands/${form.id}` : "/api/marketing/brands", { method: form.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't save the brand"); return; }
    setForm(null); load();
  }
  async function remove(b: Brand) {
    if (!(await confirmDialog(`Remove ${b.name}? If it has posts it's switched off instead, so they're kept.`))) return;
    const r = await fetch(`/api/marketing/brands/${b.id}`, { method: "DELETE" });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't remove it"); return; }
    setForm(null); load();
  }
  async function saveBudget(e: React.FormEvent) {
    e.preventDefault();
    if (!budget) return;
    const r = await fetch(`/api/marketing/brands/${budget.brand.id}/budget`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ month: budget.month, cap: budget.cap === "" ? null : budget.cap }) });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't save the cap"); return; }
    setBudget(null); load();
  }
  async function toggleRule(k: keyof Settings) {
    if (!settings || !admin) return;
    const r = await fetch("/api/marketing/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [k]: !settings[k] }) });
    if (r.ok) setSettings(await r.json());
  }

  if (!brands) return <p className="text-sm" style={muted}>Loading…</p>;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm" style={muted}>How the bot writes for each brand, what it can spend, and who signs off.</p>
        {admin && <button onClick={() => setForm({ ...blank })} className="text-sm px-4 py-2 font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>+ Add a brand</button>}
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {brands.map(b => (
          <div key={b.id} className="border p-5 space-y-3 text-sm" style={{ ...card, borderTop: `3px solid ${b.color ?? "#93c5fd"}`, opacity: b.active ? 1 : 0.55 }}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-white">{b.name}</h3>
                {!b.active && <span className="text-xs" style={muted}>Switched off</span>}
                {b.isApp && <span className="text-xs mr-2" style={muted}>App · Apps section of the PSG list</span>}
                {b.entity && <div className="text-xs" style={muted}>{b.entity.name}</div>}
              </div>
              {admin && <button onClick={() => setForm({ id: b.id, name: b.name, color: b.color ?? "#93c5fd", voice: b.voice ?? "", guidance: b.guidance ?? "", entityId: b.entityId ? String(b.entityId) : "", accountsFromId: b.accountsFromId ? String(b.accountsFromId) : "", channels: b.channels.map(c => c.platform), approverIds: b.approvers.map(a => a.id), active: b.active, isApp: !!b.isApp, appKey: b.appKey ?? "" })} className="text-xs text-blue-400 hover:text-blue-300">Edit</button>}
            </div>
            <div><div className="text-xs" style={muted}>Voice</div><div className="text-white">{b.voice || <span style={muted}>Not written yet</span>}</div></div>
            <div>
              <div className="text-xs" style={muted}>Channels{b.accountsFrom ? ` · on ${b.accountsFrom.name}'s accounts` : ""}</div>
              <ChannelConnect brandId={b.id} channels={b.channels} canConnect={admin && !b.accountsFrom} onChanged={load} />
            </div>
            <div>
              <div className="text-xs" style={muted}>Ad budget / month</div>
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-bold text-white">{b.cap != null ? fmtMoney(b.cap) : "No cap set"}</span>
                <span className="text-xs" style={muted}>{b.cap != null ? "cap this month" : "so no ads run"}</span>
                {admin && <button onClick={() => setBudget({ brand: b, month: monthKey(0), cap: b.cap != null ? String(b.cap) : "" })} className="text-xs text-blue-400 hover:text-blue-300 ml-auto">Set</button>}
              </div>
            </div>
            <div><div className="text-xs" style={muted}>Approver</div><div className="text-white">{b.approvers.length ? b.approvers.map(a => a.name).join(", ") : <span style={muted}>Admins (no one named)</span>}</div></div>
          </div>
        ))}
      </div>

      {settings && (
        <div className="p-5" style={{ backgroundColor: "rgba(37,99,235,0.18)" }}>
          <h3 className="font-semibold text-white mb-3">Bot rules</h3>
          <div className="grid md:grid-cols-3 gap-x-6 gap-y-3">
            {RULES.map(r => {
              const on = r.key ? settings[r.key] : true;
              return (
                <label key={r.label} className="flex items-center gap-3 text-sm text-white" title={r.key ? undefined : "Always on: built into the Hub"}>
                  <input type="checkbox" className="w-4 h-4" checked={on} disabled={!r.key || !admin} onChange={() => r.key && toggleRule(r.key)} />
                  {r.label}{!r.key && <span className="text-xs" style={{ color: "#bfdbfe" }}>(always)</span>}
                </label>
              );
            })}
          </div>
        </div>
      )}

      {budget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
          <form onSubmit={saveBudget} className="w-full max-w-sm border p-6 space-y-4" style={card}>
            <h2 className="font-semibold text-white">{budget.brand.name}: ad cap</h2>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Month</span>
              <select className={inp} style={inpStyle} value={budget.month} onChange={e => setBudget({ ...budget, month: e.target.value })}>
                {[0, 1, 2, 3].map(o => <option key={o} value={monthKey(o)}>{monthName(monthKey(o))}</option>)}
              </select></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Cap (£) — leave blank for no ads that month</span>
              <input type="number" min={0} step="any" className={inp} style={inpStyle} value={budget.cap} onChange={e => setBudget({ ...budget, cap: e.target.value })} /></label>
            <div className="flex gap-2">
              <button type="submit" className="flex-1 py-2 text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
              <button type="button" onClick={() => setBudget(null)} className="px-4 py-2 text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
          <form onSubmit={save} className="w-full max-w-lg border p-6 space-y-4 max-h-[90vh] overflow-y-auto" style={card}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-white">{form.id ? `Edit ${form.name}` : "Add a brand"}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="Close" className="text-lg hover:text-white" style={muted}>✕</button>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <label className="block"><span className="block text-xs mb-1" style={muted}>Name *</span>
                <input required className={inp} style={inpStyle} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Colour</span>
                <input type="color" className="h-[38px] w-16 border" style={inpStyle} value={form.color} onChange={e => setForm({ ...form, color: e.target.value })} /></label>
            </div>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Company — people limited to companies only see their own company&apos;s brands</span>
              <select className={inp} style={inpStyle} value={form.entityId} onChange={e => setForm({ ...form, entityId: e.target.value })}>
                <option value="">None</option>
                {entities.map(en => <option key={en.id} value={en.id}>{en.name}</option>)}
              </select></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Voice — how the bot writes for this brand</span>
              <textarea rows={3} className={inp} style={inpStyle} value={form.voice} onChange={e => setForm({ ...form, voice: e.target.value })} placeholder="e.g. Direct, confident, practical. Short headlines." /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Anything else the bot must know</span>
              <textarea rows={3} className={inp} style={inpStyle} value={form.guidance} onChange={e => setForm({ ...form, guidance: e.target.value })} placeholder="Words to use or avoid, links to include, hashtags…" /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Posts on — a division keeps its own voice, approvers and ad budget but can post on its parent brand&apos;s accounts</span>
              <select className={inp} style={inpStyle} value={form.accountsFromId} onChange={e => setForm({ ...form, accountsFromId: e.target.value })}>
                <option value="">Its own accounts</option>
                {brands.filter(x => x.id !== form.id && !x.accountsFromId).map(x => <option key={x.id} value={x.id}>{x.name}&apos;s accounts</option>)}
              </select></label>
            <label className="flex items-center gap-2 text-sm text-white">
              <input type="checkbox" className="w-4 h-4" checked={form.isApp} onChange={e => setForm({ ...form, isApp: e.target.checked })} />
              One of PSG&apos;s apps: shows in the Apps section of the PSG mailing list
            </label>
            {form.isApp && <label className="block"><span className="block text-xs mb-1" style={muted}>App key — how the app names itself when it sends new contacts in</span>
              <input className={inp} style={inpStyle} value={form.appKey} onChange={e => setForm({ ...form, appKey: e.target.value })} placeholder="e.g. stage-door" /></label>}
            <fieldset>
              <legend className="text-xs mb-2" style={muted}>Channels</legend>
              <div className="grid grid-cols-2 gap-1.5">
                {CHANNELS.map(c => (
                  <label key={c.key} className="flex items-center gap-2 text-sm text-white">
                    <input type="checkbox" className="w-4 h-4" checked={form.channels.includes(c.key)} onChange={e => setForm({ ...form, channels: e.target.checked ? [...form.channels, c.key] : form.channels.filter(x => x !== c.key) })} />{c.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-xs mb-2" style={muted}>Approvers — none ticked means admins approve</legend>
              <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                {staff.map(s => (
                  <label key={s.id} className="flex items-center gap-2 text-sm text-white">
                    <input type="checkbox" className="w-4 h-4" checked={form.approverIds.includes(s.id)} onChange={e => setForm({ ...form, approverIds: e.target.checked ? [...form.approverIds, s.id] : form.approverIds.filter(x => x !== s.id) })} />{s.name}
                  </label>
                ))}
              </div>
            </fieldset>
            {form.id && (
              <label className="flex items-center gap-2 text-sm text-white">
                <input type="checkbox" className="w-4 h-4" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} />Active (the bot writes for it)
              </label>
            )}
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="flex-1 py-2 text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save"}</button>
              {form.id && <button type="button" onClick={() => { const b = brands.find(x => x.id === form.id); if (b) remove(b); }} className="px-3 py-2 text-sm border text-red-400" style={{ borderColor: "rgba(248,113,113,0.3)" }}>Remove</button>}
              <button type="button" onClick={() => setForm(null)} className="px-4 py-2 text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
