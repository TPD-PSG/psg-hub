"use client";

// Apps development stage 6 (15 Dec 2026): the app's "Launch and money" tab. Launch checklist; costs a month from
// Software & subscriptions (shared subscriptions split equally unless a share is set); revenue from the app's live
// feed (Square) or typed in from Sage; hosting, payments and domains with their renewal dates.
import { useState } from "react";
import Link from "next/link";
import { Check, Plus, Trash2 } from "lucide-react";
import { fmtMonthYear } from "@/lib/format";
import { dayText, launchProgress, pounds, revenueMonthly, type AppRevenueView, type CostLineView, type DevAppView, type DomainView, type LaunchItemView } from "@/lib/devAppsCore";
import { SidePanel, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, inputCls, inputStyle, muted, bad, good } from "@/components/apps/AppsUi";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
  return json;
}
type Costs = { lines: CostLineView[]; monthly: number; missing: number };
type Choice = { id: number; name: string; vendor: string | null; status: string; period: string; cost: number | null };
const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block text-sm"><span className="text-white font-semibold">{label}</span>{hint && <span className="text-xs ml-2" style={muted}>{hint}</span>}<div className="mt-1">{children}</div></label>
);
const Section = ({ title, right, children, label }: { title: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; label: string }) => (
  <section className="rounded-xl border p-4" style={card} aria-label={label}>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2"><h2 className="text-base font-bold text-white m-0">{title}</h2>{right}</div>
    {children}
  </section>
);
const MONTH_NOW = () => new Date().toISOString().slice(0, 7);

export function LaunchTab({ app: initialApp, initialItems, initialCosts, initialDomains, revenue, canManage }: {
  app: DevAppView; initialItems: LaunchItemView[]; initialCosts: Costs; initialDomains: DomainView[]; revenue: AppRevenueView; canManage: boolean;
}) {
  const [app, setApp] = useState(initialApp);
  const [items, setItems] = useState(initialItems);
  const [costs, setCosts] = useState(initialCosts);
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [domains, setDomains] = useState(initialDomains);
  const [panel, setPanel] = useState<null | "cost" | "money" | { domain: DomainView | null }>(null);
  const [newItem, setNewItem] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/apps/dev/${app.key}`;
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); return true; } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); return false; } finally { setBusy(false); }
  }
  const reloadItems = async () => setItems((await call(`${base}/launch`, "GET")).items);
  const reloadDomains = async () => setDomains((await call(`${base}/domains`, "GET")).domains);
  async function openCostPicker() {
    setPanel("cost");
    if (!choices) await act(async () => setChoices((await call(`${base}/costs`, "GET")).choices));
  }
  const prog = launchProgress(items);
  const linked = new Set(costs.lines.map(l => l.softwareId));

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-start">
        <Section label="Launch checklist" title={<>Launch checklist <span className="font-normal text-sm" style={muted}>{prog.done} of {prog.total} done</span></>}>
          <div className="h-2 rounded-full overflow-hidden mb-3" style={{ background: "var(--psg-dark-bg)" }} aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${prog.total ? Math.round((prog.done / prog.total) * 100) : 0}%`, background: "#7FD1A3" }} />
          </div>
          <ul className="m-0 p-0 list-none">
            {items.map(i => (
              <li key={i.id} className="flex items-start gap-3 py-2 border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <button type="button" disabled={!canManage || busy} aria-pressed={i.done} aria-label={`${i.done ? "Not done" : "Done"}: ${i.title}`}
                  onClick={() => void act(async () => { await call(`${base}/launch/${i.id}`, "PATCH", { done: !i.done }); await reloadItems(); })}
                  className="mt-0.5 w-6 h-6 shrink-0 rounded-full border-2 flex items-center justify-center disabled:cursor-default"
                  style={i.done ? { background: "#7FD1A3", borderColor: "#7FD1A3", color: "#000C3B" } : { borderColor: "var(--psg-card-border)", color: "transparent" }}>
                  <Check size={14} aria-hidden strokeWidth={3} />
                </button>
                <div className="flex-1 min-w-0 text-sm">
                  <span className="text-white" style={i.done ? { opacity: 0.65, textDecoration: "line-through" } : undefined}>{i.title}</span>
                  {i.done && i.doneBy && <span className="block text-xs" style={muted}>{i.doneBy}{i.doneAt ? `, ${dayText(i.doneAt.slice(0, 10), true)}` : ""}</span>}
                </div>
                {canManage && <button type="button" disabled={busy} aria-label={`Remove ${i.title}`} onClick={() => { if (confirm(`Take "${i.title}" off the checklist?`)) void act(async () => { await call(`${base}/launch/${i.id}`, "DELETE"); await reloadItems(); }); }} className="p-1 rounded" style={muted}><Trash2 size={14} aria-hidden /></button>}
              </li>
            ))}
          </ul>
          {canManage && (
            <form className="flex gap-2 pt-2" onSubmit={e => { e.preventDefault(); void act(async () => { await call(`${base}/launch`, "POST", { title: newItem }); setNewItem(""); await reloadItems(); }); }}>
              <input aria-label="New checklist item" value={newItem} maxLength={200} onChange={e => setNewItem(e.target.value)} placeholder="Add something to the checklist" className={inputCls} style={inputStyle} />
              <button type="submit" disabled={busy || !newItem.trim()} className={btnGhost} style={btnGhostStyle}><Plus size={13} aria-hidden /> Add</button>
            </form>
          )}
        </Section>

        <div className="space-y-4">
          <Section label="Costs a month" title={<>Costs a month <span className="text-white">{pounds(costs.monthly)}</span></>}
            right={canManage ? <button type="button" onClick={() => void openCostPicker()} className={btnGhost} style={btnGhostStyle}><Plus size={13} aria-hidden /> Add a subscription</button> : undefined}>
            {costs.lines.length === 0 ? <p className="text-sm m-0" style={muted}>No subscriptions linked yet. Link the ones this app runs on (hosting, domains, email, app stores) from Software &amp; subscriptions.</p> : (
              <ul className="m-0 p-0 list-none">
                {costs.lines.map(l => (
                  <li key={l.linkId} className="py-2 border-t text-sm flex flex-wrap items-center gap-x-3 gap-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
                    <span className="text-white font-semibold flex-1 min-w-[9rem]" style={l.status === "cancelled" ? { opacity: 0.6, textDecoration: "line-through" } : undefined}>{l.name}</span>
                    <span className="text-xs" style={muted}>{l.cost == null ? "no cost typed in yet" : `${pounds(l.cost)} a ${l.period}`}{l.linkedApps > 1 || l.shareSet ? ` · ${l.sharePct}% ${l.shareSet ? "share" : `(split ${l.linkedApps} ways)`}` : ""}</span>
                    <span className="text-white font-bold tabular-nums">{pounds(l.appMonthly)}</span>
                    {canManage && (
                      <span className="flex gap-1">
                        <button type="button" disabled={busy} className="text-xs font-bold" style={{ color: "#C9D2F0" }} onClick={() => {
                          const v = prompt(`${l.name}: this app's share in % (leave empty to split equally between the ${l.linkedApps} apps it's on)`, l.shareSet ? String(l.sharePct) : "");
                          if (v !== null) void act(async () => setCosts((await call(`${base}/costs/${l.linkId}`, "PATCH", { sharePct: v.trim() || null })).costs));
                        }}>Share</button>
                        <button type="button" disabled={busy} aria-label={`Take ${l.name} off this app`} onClick={() => { if (confirm(`Take ${l.name} off ${app.name}'s costs? It stays in Software & subscriptions.`)) void act(async () => setCosts((await call(`${base}/costs/${l.linkId}`, "DELETE")).costs)); }} className="p-1" style={muted}><Trash2 size={13} aria-hidden /></button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {costs.missing > 0 && <p className="text-xs m-0 mt-2" style={bad}>{costs.missing} subscription{costs.missing > 1 ? "s have" : " has"} no cost yet, so the total is short. Add it in Software &amp; subscriptions.</p>}
            <p className="text-xs m-0 mt-2"><Link href="/assets/software" style={{ color: "#C9D2F0" }}>Software &amp; subscriptions →</Link></p>
          </Section>

          <Section label="Revenue" title="Revenue" right={canManage ? <button type="button" onClick={() => setPanel("money")} className={btnGhost} style={btnGhostStyle}>Edit</button> : undefined}>
            <Revenue r={revenue} />
            {revenue.source !== "feed" && <p className="text-xs m-0 mt-2" style={muted}>{app.feedKey ? "" : "This app has no live feed yet, so type its monthly revenue in from Sage."}</p>}
            <p className="text-sm m-0 mt-2">
              <span style={muted}>A month after costs: </span>
              <strong className="text-white">{(() => { const rev = revenueMonthly(revenue); return rev == null ? "—" : pounds(Math.round((rev - costs.monthly) * 100) / 100); })()}</strong>
            </p>
          </Section>

          <Section label="Running it" title="Running it" right={canManage ? <button type="button" onClick={() => setPanel("money")} className={btnGhost} style={btnGhostStyle}>Edit</button> : undefined}>
            <dl className="text-sm m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt style={muted}>Company</dt><dd className="m-0 text-white">{app.company ?? "—"}</dd>
              <dt style={muted}>Hosting</dt><dd className="m-0 text-white">{app.hosting ?? "—"}</dd>
              <dt style={muted}>Payments</dt><dd className="m-0 text-white">{app.payments ?? "—"}</dd>
            </dl>
          </Section>
        </div>
      </div>

      <Section label="Domains" title="Domains" right={canManage ? <button type="button" onClick={() => setPanel({ domain: null })} className={btnGhost} style={btnGhostStyle}><Plus size={13} aria-hidden /> Add a domain</button> : undefined}>
        {domains.length === 0 ? <p className="text-sm m-0" style={muted}>No domains yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs" style={muted}><th className="py-1.5 pr-3 font-semibold">Domain</th><th className="py-1.5 pr-3 font-semibold">Registered with</th><th className="py-1.5 pr-3 font-semibold">Renews</th><th className="py-1.5 pr-3 font-semibold">Auto-renew</th><th /></tr></thead>
              <tbody>
                {domains.map(d => {
                  const days = d.renewsOn ? Math.round((Date.parse(d.renewsOn) - Date.parse(new Date().toISOString().slice(0, 10))) / 864e5) : null;
                  return (
                    <tr key={d.name} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-2 pr-3 text-white font-semibold">{d.name}</td>
                      <td className="py-2 pr-3 text-white">{d.registrar ?? <span style={muted}>—</span>}</td>
                      <td className="py-2 pr-3">{d.renewsOn ? <span style={days != null && days <= 30 ? bad : { color: "#fff" }}>{dayText(d.renewsOn, true)}{days != null && days <= 30 ? (days < 0 ? " (passed)" : ` (${days} days)`) : ""}</span> : <span style={muted}>not set</span>}</td>
                      <td className="py-2 pr-3">{d.autoRenew ? <span style={good}>Yes</span> : <span style={bad}>No</span>}</td>
                      <td className="py-2 text-right">{canManage && <button type="button" onClick={() => setPanel({ domain: d })} className="text-xs font-bold" style={{ color: "#C9D2F0" }}>Edit</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {panel === "cost" && (
        <SidePanel title="Add a subscription" onClose={() => setPanel(null)}>
          <p className="text-sm m-0" style={muted}>Pick what {app.name} runs on. A subscription on several apps is split equally between them; you can set a share after.</p>
          {!choices ? <p className="text-sm m-0" style={muted}>Loading…</p> : (
            <ul className="m-0 p-0 list-none">
              {choices.filter(c => !linked.has(c.id)).map(c => (
                <li key={c.id} className="flex items-center gap-2 py-2 border-t text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                  <span className="flex-1 text-white">{c.name}{c.vendor ? <span style={muted}> · {c.vendor}</span> : null}<span className="block text-xs" style={muted}>{c.cost == null ? "no cost yet" : `${pounds(c.cost)} a ${c.period}`}</span></span>
                  <button type="button" disabled={busy} className={btnGhost} style={btnGhostStyle} onClick={() => void act(async () => { setCosts((await call(`${base}/costs`, "POST", { softwareId: c.id })).costs); setPanel(null); })}>Add</button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs m-0" style={muted}>Not listed? Add it first in <Link href="/assets/software" style={{ color: "#C9D2F0" }}>Software &amp; subscriptions</Link>.</p>
          {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        </SidePanel>
      )}
      {panel === "money" && <MoneyForm app={app} busy={busy} error={error} onClose={() => setPanel(null)}
        onSave={b => void act(async () => { const j = await call(base, "PATCH", b); setApp(j.app); setPanel(null); location.reload(); })} />}
      {panel && typeof panel === "object" && <DomainForm d={panel.domain} busy={busy} error={error} onClose={() => setPanel(null)}
        onSave={b => void act(async () => { await call(`${base}/domains`, "POST", b); await reloadDomains(); setPanel(null); })}
        onDelete={panel.domain ? () => void act(async () => { await call(`${base}/domains/${encodeURIComponent(panel.domain!.name)}`, "DELETE"); await reloadDomains(); setPanel(null); }) : undefined} />}
    </div>
  );
}

function Revenue({ r }: { r: AppRevenueView }) {
  if (r.source === "feed") return (
    <div className="text-sm space-y-1">
      <p className="m-0"><span style={muted}>Coming in a month (from the app, through Square): </span><strong className="text-white">{pounds(r.recurring)}</strong></p>
      <ul className="m-0 p-0 list-none flex flex-wrap gap-x-4 text-xs" style={muted}>{r.months.map(m => <li key={m.month}>{fmtMonthYear(m.month)}: <span className="text-white">{pounds(m.paid)}</span> paid</li>)}</ul>
      {r.note && <p className="text-xs m-0" style={muted}>{r.note}</p>}
    </div>
  );
  if (r.source === "sage") return <p className="text-sm m-0"><span style={muted}>A month (from Sage{r.month ? `, ${fmtMonthYear(r.month)}` : ""}): </span><strong className="text-white">{pounds(r.monthly)}</strong></p>;
  if (r.source === "feed-off") return <p className="text-sm m-0" style={muted}>The app&rsquo;s feed isn&rsquo;t answering ({r.reason}). Type a Sage figure in meanwhile.</p>;
  return <p className="text-sm m-0" style={muted}>None yet.</p>;
}

function MoneyForm({ app, busy, error, onClose, onSave }: { app: DevAppView; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ company: app.company ?? "", hosting: app.hosting ?? "", payments: app.payments ?? "", revenueSage: app.revenueSage == null ? "" : String(app.revenueSage), revenueSageMonth: app.revenueSageMonth ?? MONTH_NOW() });
  return (
    <SidePanel title="Running it and revenue" onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave({ ...f, revenueSageMonth: f.revenueSage.trim() ? f.revenueSageMonth : null }); }}>
        <Field label="Company" hint="who owns it"><input value={f.company} maxLength={160} onChange={e => setF(x => ({ ...x, company: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Hosting" hint="e.g. Railway (EU West)"><input value={f.hosting} maxLength={160} onChange={e => setF(x => ({ ...x, hosting: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Payments" hint="e.g. Square, Stripe Connect"><input value={f.payments} maxLength={160} onChange={e => setF(x => ({ ...x, payments: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Revenue a month" hint="from Sage, before VAT"><input inputMode="decimal" value={f.revenueSage} onChange={e => setF(x => ({ ...x, revenueSage: e.target.value }))} className={inputCls} style={inputStyle} placeholder="£" /></Field>
          <Field label="For"><input type="month" value={f.revenueSageMonth} onChange={e => setF(x => ({ ...x, revenueSageMonth: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        </div>
        {app.feedKey && <p className="text-xs m-0" style={muted}>{app.name} sends its own revenue to the Hub; the Sage figure is only used when that feed isn&rsquo;t answering.</p>}
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Save"}</button>
      </form>
    </SidePanel>
  );
}

function DomainForm({ d, busy, error, onClose, onSave, onDelete }: { d: DomainView | null; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ name: d?.name ?? "", registrar: d?.registrar ?? "Squarespace", renewsOn: d?.renewsOn ?? "", autoRenew: d?.autoRenew ?? true, note: d?.note ?? "" });
  return (
    <SidePanel title={d ? d.name : "Add a domain"} onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
        <Field label="Domain"><input required readOnly={!!d} value={f.name} maxLength={120} onChange={e => setF(x => ({ ...x, name: e.target.value }))} className={inputCls} style={inputStyle} placeholder="ticketnest.uk" /></Field>
        <Field label="Registered with"><input value={f.registrar} maxLength={80} onChange={e => setF(x => ({ ...x, registrar: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Renews on" hint="you're reminded 30 days before"><input type="date" value={f.renewsOn} onChange={e => setF(x => ({ ...x, renewsOn: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.autoRenew} onChange={e => setF(x => ({ ...x, autoRenew: e.target.checked }))} /> Renews by itself</label>
        <Field label="Note"><input value={f.note} maxLength={400} onChange={e => setF(x => ({ ...x, note: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Save"}</button>
          {onDelete && <button type="button" disabled={busy} onClick={() => { if (confirm(`Take ${d?.name} off this app?`)) onDelete(); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}>Remove</button>}
        </div>
      </form>
    </SidePanel>
  );
}
