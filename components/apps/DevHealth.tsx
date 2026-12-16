"use client";

// Apps development stage 9 (16 Dec 2026): health and renewals. The app's Health tab (up or down, uptime, check
// settings, incidents with cause and fix, deploys and how to roll back, its renewals) and the Health and renewals
// page across all launching and live apps.
import { useState } from "react";
import Link from "next/link";
import { ExternalLink, Plus, RefreshCw } from "lucide-react";
import { dayText, type DevAppView } from "@/lib/devAppsCore";
import {
  RENEWAL_KINDS, currentVersions, dayBars, dueText, lengthText, renewalKindLabel, stateText, uptimePct,
  type AppHealthView, type DeployView, type HealthTabView, type IncidentView, type RenewalDue, type UpkeepView,
} from "@/lib/devHealthCore";
import { SidePanel, bad, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, good, inputCls, inputStyle, muted } from "@/components/apps/AppsUi";

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block text-sm"><span className="text-white font-semibold">{label}</span>{hint && <span className="text-xs ml-2" style={muted}>{hint}</span>}<div className="mt-1">{children}</div></label>
);
const Section = ({ title, right, children, note }: { title: string; right?: React.ReactNode; children: React.ReactNode; note?: string }) => (
  <section className="rounded-xl border p-4" style={card} aria-label={title}>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-1"><h2 className="text-base font-bold text-white m-0">{title}</h2>{right}</div>
    {note && <p className="text-xs m-0 mb-2" style={muted}>{note}</p>}
    {children}
  </section>
);
const linkStyle = { color: "#C9D2F0" };
const amber = { color: "#F5C97A" };
const TODAY = () => new Date().toISOString().slice(0, 10);
const timeText = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const localInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
  return json;
}

export function StateBadge({ h }: { h: Pick<AppHealthView, "state" | "since" | "checked" | "checkOn"> }) {
  const colour = !h.checked || h.state === "unknown" ? "#8A93B5" : h.state === "up" ? "#3FB37F" : "#E5534B";
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
      <span aria-hidden className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: colour }} />
      {stateText(h, new Date())}
    </span>
  );
}

function Bars({ days, today }: { days: { day: string; checks: number; fails: number }[]; today: string }) {
  const bars = dayBars(days, today, 90);
  const colour = { none: "#3A4266", good: "#3FB37F", some: "#E3A73B", down: "#E5534B" } as const;
  return (
    <div className="flex gap-[2px] items-end h-8" aria-label="Last 90 days">
      {bars.map(b => <span key={b.day} title={`${dayText(b.day, true)}: ${b.pct === null ? "not checked" : `${b.pct}% up`}`} className="flex-1 h-full rounded-sm" style={{ background: colour[b.level], minWidth: 2 }} />)}
    </div>
  );
}

function RenewalList({ list, canManage, onDone, onEdit, onDomain, showApp }: { list: RenewalDue[]; canManage: boolean; onDone: (r: RenewalDue) => void; onEdit: (r: RenewalDue) => void; onDomain: (r: RenewalDue) => void; showApp?: boolean }) {
  if (!list.length) return <p className="text-sm m-0" style={muted}>Nothing to renew yet.</p>;
  return (
    <ul className="m-0 p-0 list-none">
      {list.map(r => (
        <li key={r.key} className="border-t py-2 flex flex-wrap items-start gap-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
          <div className="min-w-0 flex-1">
            <div className="text-white font-semibold">{r.name}{showApp && r.appName && <span className="font-normal" style={muted}> · {r.appName}</span>}</div>
            <div className="text-xs" style={r.late ? bad : r.soon ? amber : muted}>{renewalKindLabel(r.kind)} · {dueText(r)}</div>
            {(r.note || r.everyMonths || r.lastDoneOn) && <div className="text-xs" style={muted}>{[r.note, r.source === "renewal" && r.everyMonths ? `every ${r.everyMonths} month${r.everyMonths === 1 ? "" : "s"}` : null, r.lastDoneOn ? `last done ${dayText(r.lastDoneOn, true)}${r.lastDoneBy ? ` by ${r.lastDoneBy}` : ""}` : null].filter(Boolean).join(" · ")}</div>}
          </div>
          {canManage && r.source === "renewal" && <>
            <button type="button" onClick={() => onDone(r)} className={btnGhost} style={btnGhostStyle}>Done</button>
            <button type="button" onClick={() => onEdit(r)} className={btnGhost} style={btnGhostStyle}>Edit</button>
          </>}
          {canManage && r.source === "domain" && <button type="button" onClick={() => onDomain(r)} className={btnGhost} style={btnGhostStyle}>Renewed</button>}
        </li>
      ))}
    </ul>
  );
}

// ── The app's Health tab ────────────────────────────────────────────────────────────────────────────────
type TabPanel = null | "settings" | { incident: IncidentView | null } | { deploy: DeployView | null } | { renewal: RenewalDue | null } | { domain: RenewalDue };

export function HealthTab({ app, initial, canManage, base, origin }: { app: DevAppView; initial: HealthTabView; canManage: boolean; base: string; origin: string }) {
  const [v, setV] = useState(initial);
  const [panel, setPanel] = useState<TabPanel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const api = `/api/apps/dev/${app.key}/health`;

  async function run(url: string, method: string, body?: unknown, refresh = true) {
    setBusy(true); setError(null);
    try {
      const json = await call(url, method, body);
      if (json?.health) setV(json);
      else if (refresh) setV(await (await fetch(api, { cache: "no-store" })).json());
      setPanel(null);
      return json;
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); return null; }
    finally { setBusy(false); }
  }

  const h = v.health;
  const versions = currentVersions(v.deploys);
  const today = TODAY();
  const statusUrl = `${origin}/status/${app.key}`;

  return (
    <div className="space-y-4">
      {error && !panel && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-start">
        <div className="space-y-4">
          <Section title="Up or down" right={canManage && <div className="flex gap-2">
            {h.checked && <button type="button" disabled={busy} onClick={() => run(api, "POST")} className={btnGhost} style={btnGhostStyle}><RefreshCw size={14} aria-hidden /> Check now</button>}
            <button type="button" onClick={() => setPanel("settings")} className={btnGhost} style={btnGhostStyle}>Settings</button>
          </div>}
            note={h.checked ? `Checked every 2 minutes: ${h.checkUrl || h.url}. Two misses in a row count as down and alert the Apps people and Teams.` : "Only launching and live apps with an address are checked."}>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-3">
              <StateBadge h={h} />
              {h.checkedAt && <span className="text-sm" style={muted}>Last check {timeText(h.checkedAt)}{h.ms !== null ? ` · ${h.ms} ms` : ""}</span>}
              {h.error && h.state !== "up" && <span className="text-sm" style={bad}>{h.error}</span>}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm mb-3">
              <span><span style={muted}>Last 30 days </span><strong className="text-white">{h.uptime30 === null ? "no checks yet" : `${h.uptime30}% up`}</strong></span>
              <span><span style={muted}>Last 90 days </span><strong className="text-white">{(() => { const p = uptimePct(v.days); return p === null ? "no checks yet" : `${p}% up`; })()}</strong></span>
              <span><span style={muted}>Certificate </span><strong className="text-white">{h.sslExpiresOn ? `runs to ${dayText(h.sslExpiresOn, true)}` : "not read yet"}</strong></span>
            </div>
            <Bars days={v.days} today={today} />
            {h.statusPage && <p className="text-sm mt-3 mb-0"><span style={muted}>Public status page: </span><a href={statusUrl} target="_blank" rel="noreferrer" className="no-underline font-semibold" style={linkStyle}>{statusUrl.replace(/^https?:\/\//, "")} <ExternalLink size={12} className="inline" aria-hidden /></a></p>}
          </Section>

          <Section title="Incidents" right={canManage && <button type="button" onClick={() => setPanel({ incident: null })} className={btnGhost} style={btnGhostStyle}><Plus size={14} aria-hidden /> Add</button>}
            note="The Hub opens one when the app stops answering and closes it when it's back. Add the cause and the fix.">
            {!v.incidents.length ? <p className="text-sm m-0" style={muted}>No incidents.</p> : (
              <ul className="m-0 p-0 list-none">
                {v.incidents.map(i => (
                  <li key={i.id} className="border-t py-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-white font-semibold">{i.title} {!i.endedAt && <span className="text-xs font-bold px-1.5 py-0.5 rounded ml-1" style={{ background: "#5A1F1B", color: "#FFB4A8" }}>Ongoing</span>}</div>
                        <div className="text-xs" style={muted}>{timeText(i.startedAt)}{i.endedAt ? ` · lasted ${lengthText(new Date(i.endedAt).getTime() - new Date(i.startedAt).getTime())}` : ""}{i.auto ? " · found by the Hub" : i.addedBy ? ` · added by ${i.addedBy}` : ""}{i.public ? "" : " · not on the status page"}</div>
                        {i.cause && <div className="mt-1"><span style={muted}>Cause: </span><span className="text-white">{i.cause}</span></div>}
                        {i.fix ? <div><span style={muted}>Fix: </span><span className="text-white">{i.fix}</span></div> : i.endedAt && <div className="text-xs" style={amber}>No fix written yet</div>}
                      </div>
                      {canManage && <button type="button" onClick={() => setPanel({ incident: i })} className={btnGhost} style={btnGhostStyle}>Edit</button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="space-y-4">
          <Section title="Deploys" right={canManage && <button type="button" onClick={() => setPanel({ deploy: null })} className={btnGhost} style={btnGhostStyle}><Plus size={14} aria-hidden /> Add</button>}>
            <div className="grid grid-cols-2 gap-3 mb-2">
              {(["live", "test"] as const).map(env => (
                <div key={env} className="rounded-lg border p-2" style={{ borderColor: "var(--psg-card-border)" }}>
                  <div className="text-xs" style={muted}>{env === "live" ? "On live" : "On test"}</div>
                  <div className="text-white font-semibold break-words">{versions[env]?.version ?? "Not recorded"}</div>
                  {versions[env] && <div className="text-xs" style={muted}>{dayText(versions[env]!.deployedOn, true)}</div>}
                </div>
              ))}
            </div>
            {v.deploys.length > 0 && (
              <ul className="m-0 p-0 list-none">
                {v.deploys.slice(0, 12).map(d => (
                  <li key={d.id} className="border-t py-1.5 flex items-start gap-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                    <div className="min-w-0 flex-1"><span className="text-white font-semibold">{d.version}</span> <span style={muted}>· {d.env} · {dayText(d.deployedOn, true)}</span>{d.note && <div className="text-xs" style={muted}>{d.note}</div>}</div>
                    {canManage && <button type="button" onClick={() => setPanel({ deploy: d })} className="text-xs font-semibold bg-transparent border-0 cursor-pointer" style={linkStyle}>Edit</button>}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 text-sm">
              <div className="text-white font-semibold">How to roll back</div>
              {v.rollback ? <p className="m-0 mt-1 whitespace-pre-wrap" style={{ color: "#DCE2F5" }}>{v.rollback}</p> : <p className="m-0 mt-1" style={amber}>Not written yet{canManage ? ": add it in Settings" : ""}.</p>}
            </div>
          </Section>

          <Section title="Renewals" right={canManage && <button type="button" onClick={() => setPanel({ renewal: null })} className={btnGhost} style={btnGhostStyle}><Plus size={14} aria-hidden /> Add</button>}
            note="Shown in Waiting on you 30 days before (certificates 14 days). One due in a freeze week is due the day before the freeze.">
            <RenewalList list={v.renewals} canManage={canManage} onDone={r => run(`/api/apps/dev/upkeep/renewals/${r.id}`, "PATCH", { done: true })} onEdit={r => setPanel({ renewal: r })} onDomain={r => setPanel({ domain: r })} />
            <p className="text-xs mt-2 mb-0" style={muted}>Domains are added on the <Link href={`${base}/apps/app/${app.key}?tab=launch`} className="no-underline font-semibold" style={linkStyle}>Launch and money</Link> tab.</p>
          </Section>
        </div>
      </div>

      {panel === "settings" && <SettingsForm v={v} busy={busy} error={error} onClose={() => { setPanel(null); setError(null); }} onSave={b => run(api, "PATCH", b)} />}
      {panel && typeof panel === "object" && "incident" in panel && <IncidentForm i={panel.incident} busy={busy} error={error} onClose={() => { setPanel(null); setError(null); }}
        onSave={b => run(panel.incident ? `${api}/items/${panel.incident.id}?type=incident` : `${api}/items?type=incident`, panel.incident ? "PATCH" : "POST", b)}
        onDelete={panel.incident ? () => run(`${api}/items/${panel.incident!.id}?type=incident`, "DELETE") : undefined} />}
      {panel && typeof panel === "object" && "deploy" in panel && <DeployForm d={panel.deploy} busy={busy} error={error} onClose={() => { setPanel(null); setError(null); }}
        onSave={b => run(panel.deploy ? `${api}/items/${panel.deploy.id}?type=deploy` : `${api}/items?type=deploy`, panel.deploy ? "PATCH" : "POST", b)}
        onDelete={panel.deploy ? () => run(`${api}/items/${panel.deploy!.id}?type=deploy`, "DELETE") : undefined} />}
      {panel && typeof panel === "object" && "renewal" in panel && <RenewalForm r={panel.renewal} fixedApp={app.key} busy={busy} error={error} onClose={() => { setPanel(null); setError(null); }}
        onSave={b => run(panel.renewal ? `/api/apps/dev/upkeep/renewals/${panel.renewal.id}` : "/api/apps/dev/upkeep", panel.renewal ? "PATCH" : "POST", b)}
        onDelete={panel.renewal ? () => run(`/api/apps/dev/upkeep/renewals/${panel.renewal!.id}`, "DELETE") : undefined} />}
      {panel && typeof panel === "object" && "domain" in panel && <DomainForm r={panel.domain} busy={busy} error={error} onClose={() => { setPanel(null); setError(null); }} onSave={b => run("/api/apps/dev/upkeep/domains", "POST", b)} />}
    </div>
  );
}

// ── Health and renewals, across the apps ────────────────────────────────────────────────────────────────
type PagePanel = null | { renewal: RenewalDue | null } | { domain: RenewalDue };

export function UpkeepPage({ initial, apps, canManage, base }: { initial: UpkeepView; apps: { key: string; name: string }[]; canManage: boolean; base: string }) {
  const [v, setV] = useState(initial);
  const [panel, setPanel] = useState<PagePanel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(url: string, method: string, body?: unknown) {
    setBusy(true); setError(null);
    try {
      const json = await call(url, method, body);
      setV(json?.apps ? json : await (await fetch("/api/apps/dev/upkeep", { cache: "no-store" })).json());
      setPanel(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); }
    finally { setBusy(false); }
  }
  async function refresh() {
    setBusy(true);
    try { setV(await (await fetch("/api/apps/dev/upkeep", { cache: "no-store" })).json()); } finally { setBusy(false); }
  }

  const down = v.apps.filter(a => a.checked && a.state === "down");
  const soon = v.renewals.filter(r => r.soon);
  const later = v.renewals.filter(r => !r.soon);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Health and renewals</h1>
          <p className="text-sm m-0 mt-1" style={muted}>Launching and live apps, checked every 2 minutes. Renewals come into Waiting on you 30 days ahead.</p>
        </div>
        <button type="button" disabled={busy} onClick={refresh} className={btnGhost} style={btnGhostStyle}><RefreshCw size={14} aria-hidden /> Refresh</button>
      </div>
      {error && !panel && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      {down.length > 0 && <p role="status" className="rounded-lg border px-3 py-2 text-sm m-0 font-semibold" style={{ borderColor: "#7A2A24", background: "#3A1512", color: "#FFB4A8" }}>Down now: {down.map(a => a.name).join(", ")}</p>}

      <Section title="Apps">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr style={muted}><th className="text-left font-semibold py-1 pr-3">App</th><th className="text-left font-semibold py-1 pr-3">Now</th><th className="text-left font-semibold py-1 pr-3">Last 30 days</th><th className="text-left font-semibold py-1 pr-3">Answer</th><th className="text-left font-semibold py-1 pr-3">Certificate</th><th className="text-left font-semibold py-1">Status page</th></tr></thead>
            <tbody>
              {v.apps.map(a => (
                <tr key={a.key} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="py-2 pr-3"><Link href={`${base}/apps/app/${a.key}?tab=health`} className="font-semibold no-underline text-white">{a.name}</Link><div className="text-xs" style={muted}>{a.checkUrl || a.url || "no address"}</div></td>
                  <td className="py-2 pr-3"><StateBadge h={a} />{a.error && a.state !== "up" && <div className="text-xs" style={bad}>{a.error}</div>}</td>
                  <td className="py-2 pr-3 text-white">{a.uptime30 === null ? <span style={muted}>–</span> : `${a.uptime30}%`}</td>
                  <td className="py-2 pr-3 text-white">{a.ms !== null ? `${a.ms} ms` : <span style={muted}>–</span>}</td>
                  <td className="py-2 pr-3 text-white">{a.sslExpiresOn ? dayText(a.sslExpiresOn, true) : <span style={muted}>–</span>}</td>
                  <td className="py-2">{a.statusPage ? <a href={`/status/${a.key}`} target="_blank" rel="noreferrer" className="no-underline font-semibold" style={linkStyle}>Open</a> : <span style={muted}>Off</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Section title="Renewals due in the next 30 days" right={canManage && <button type="button" onClick={() => setPanel({ renewal: null })} className={btnGhost} style={btnGhostStyle}><Plus size={14} aria-hidden /> Add</button>}
          note={v.freezes.length ? `Freeze weeks ahead: ${v.freezes.map(f => `${f.title} (${dayText(f.startsOn)}–${dayText(f.endsOn)})`).join("; ")}. Anything due in one is due the day before.` : undefined}>
          <RenewalList list={soon} canManage={canManage} showApp onDone={r => run(`/api/apps/dev/upkeep/renewals/${r.id}`, "PATCH", { done: true })} onEdit={r => setPanel({ renewal: r })} onDomain={r => setPanel({ domain: r })} />
          {later.length > 0 && <>
            <h3 className="text-sm font-bold text-white mt-4 mb-0">Later</h3>
            <RenewalList list={later} canManage={canManage} showApp onDone={r => run(`/api/apps/dev/upkeep/renewals/${r.id}`, "PATCH", { done: true })} onEdit={r => setPanel({ renewal: r })} onDomain={r => setPanel({ domain: r })} />
          </>}
        </Section>

        <Section title="Incidents (last 30 days)">
          {!v.incidents.length ? <p className="text-sm m-0" style={good}>No incidents.</p> : (
            <ul className="m-0 p-0 list-none">
              {v.incidents.map(i => (
                <li key={i.id} className="border-t py-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                  <Link href={`${base}/apps/app/${i.appKey}?tab=health`} className="no-underline text-white font-semibold">{i.appName}: {i.title}</Link>
                  {!i.endedAt && <span className="text-xs font-bold px-1.5 py-0.5 rounded ml-2" style={{ background: "#5A1F1B", color: "#FFB4A8" }}>Ongoing</span>}
                  <div className="text-xs" style={muted}>{timeText(i.startedAt)}{i.endedAt ? ` · lasted ${lengthText(new Date(i.endedAt).getTime() - new Date(i.startedAt).getTime())}` : ""}{i.endedAt && !i.fix ? " · no fix written yet" : ""}</div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {panel && "renewal" in panel && <RenewalForm r={panel.renewal} apps={apps} busy={busy} error={error} onClose={() => { setPanel(null); setError(null); }}
        onSave={b => run(panel.renewal ? `/api/apps/dev/upkeep/renewals/${panel.renewal.id}` : "/api/apps/dev/upkeep", panel.renewal ? "PATCH" : "POST", b)}
        onDelete={panel.renewal ? () => run(`/api/apps/dev/upkeep/renewals/${panel.renewal!.id}`, "DELETE") : undefined} />}
      {panel && "domain" in panel && <DomainForm r={panel.domain} busy={busy} error={error} onClose={() => { setPanel(null); setError(null); }} onSave={b => run("/api/apps/dev/upkeep/domains", "POST", b)} />}
    </div>
  );
}

// ── Forms ───────────────────────────────────────────────────────────────────────────────────────────────
function Buttons({ busy, error, onDelete, what }: { busy: boolean; error: string | null; onDelete?: () => void; what: string }) {
  return <>
    {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
    <div className="flex gap-2">
      <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Save"}</button>
      {onDelete && <button type="button" disabled={busy} onClick={() => { if (confirm(`Remove this ${what}?`)) onDelete(); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}>Remove</button>}
    </div>
  </>;
}

function SettingsForm({ v, busy, error, onClose, onSave }: { v: HealthTabView; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ checkUrl: v.health.checkUrl ?? "", checkOn: v.health.checkOn, statusPage: v.health.statusPage, rollback: v.rollback ?? "" });
  return (
    <SidePanel title="Health settings" onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave({ ...f, checkUrl: f.checkUrl.trim() === (v.health.checkUrl ?? "") ? undefined : f.checkUrl }); }}>
        <Field label="Address to check" hint={`empty = the live link${v.health.url ? ` (${v.health.url})` : ""}`}><input value={f.checkUrl} maxLength={300} placeholder="https://" onChange={e => setF(x => ({ ...x, checkUrl: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.checkOn} onChange={e => setF(x => ({ ...x, checkOn: e.target.checked }))} /> Check it every 2 minutes (launching and live apps)</label>
        <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.statusPage} onChange={e => setF(x => ({ ...x, statusPage: e.target.checked }))} /> Public status page (up or down, last 90 days, incidents marked public)</label>
        <Field label="How to roll back" hint="steps to put the last good version back"><textarea value={f.rollback} maxLength={4000} rows={6} onChange={e => setF(x => ({ ...x, rollback: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Buttons busy={busy} error={error} what="" />
      </form>
    </SidePanel>
  );
}

function IncidentForm({ i, busy, error, onClose, onSave, onDelete }: { i: IncidentView | null; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ title: i?.title ?? "", startedAt: localInput(i?.startedAt ?? new Date().toISOString()), endedAt: localInput(i?.endedAt ?? null), cause: i?.cause ?? "", fix: i?.fix ?? "", public: i?.public ?? true });
  return (
    <SidePanel title={i ? "Incident" : "Add an incident"} onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave({ ...f, startedAt: fromLocal(f.startedAt), endedAt: fromLocal(f.endedAt) }); }}>
        <Field label="What went wrong"><input required value={f.title} maxLength={200} onChange={e => setF(x => ({ ...x, title: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Started"><input required type="datetime-local" value={f.startedAt} onChange={e => setF(x => ({ ...x, startedAt: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
          <Field label="Ended" hint="empty = still going"><input type="datetime-local" value={f.endedAt} onChange={e => setF(x => ({ ...x, endedAt: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        </div>
        <Field label="Cause"><textarea value={f.cause} maxLength={2000} rows={3} onChange={e => setF(x => ({ ...x, cause: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Fix"><textarea value={f.fix} maxLength={2000} rows={3} onChange={e => setF(x => ({ ...x, fix: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.public} onChange={e => setF(x => ({ ...x, public: e.target.checked }))} /> Show on the public status page (what went wrong, times and fix; never the cause)</label>
        <Buttons busy={busy} error={error} onDelete={onDelete} what="incident" />
      </form>
    </SidePanel>
  );
}

function DeployForm({ d, busy, error, onClose, onSave, onDelete }: { d: DeployView | null; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ env: d?.env ?? "live", version: d?.version ?? "", deployedOn: d?.deployedOn ?? TODAY(), note: d?.note ?? "" });
  return (
    <SidePanel title={d ? "Deploy" : "Add a deploy"} onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
        <Field label="Where"><select value={f.env} onChange={e => setF(x => ({ ...x, env: e.target.value as "live" | "test" }))} className={inputCls} style={inputStyle}><option value="live">Live</option><option value="test">Test</option></select></Field>
        <Field label="Version" hint="e.g. 1.4.0 or the commit"><input required value={f.version} maxLength={60} onChange={e => setF(x => ({ ...x, version: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Date"><input required type="date" value={f.deployedOn} onChange={e => setF(x => ({ ...x, deployedOn: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Field label="Note"><textarea value={f.note} maxLength={1000} rows={3} onChange={e => setF(x => ({ ...x, note: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Buttons busy={busy} error={error} onDelete={onDelete} what="deploy" />
      </form>
    </SidePanel>
  );
}

function RenewalForm({ r, fixedApp, apps, busy, error, onClose, onSave, onDelete }: { r: RenewalDue | null; fixedApp?: string; apps?: { key: string; name: string }[]; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ kind: r?.kind ?? "key", name: r?.name ?? "", dueOn: r?.dueOn ?? "", everyMonths: r?.everyMonths ? String(r.everyMonths) : "", note: r?.note ?? "", appKey: r?.appKey ?? fixedApp ?? "" });
  return (
    <SidePanel title={r ? "Renewal" : "Add a renewal"} onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave({ ...f, everyMonths: f.everyMonths || null }); }}>
        <Field label="What"><select value={f.kind} onChange={e => setF(x => ({ ...x, kind: e.target.value as typeof f.kind }))} className={inputCls} style={inputStyle}>{RENEWAL_KINDS.filter(k => k.key !== "domain").map(k => <option key={k.key} value={k.key}>{k.label}</option>)}</select></Field>
        <Field label="Name" hint="e.g. Square access token"><input required value={f.name} maxLength={200} onChange={e => setF(x => ({ ...x, name: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        {apps && <Field label="App"><select value={f.appKey} onChange={e => setF(x => ({ ...x, appKey: e.target.value }))} className={inputCls} style={inputStyle}><option value="">All apps</option>{apps.map(a => <option key={a.key} value={a.key}>{a.name}</option>)}</select></Field>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Due"><input required type="date" value={f.dueOn} onChange={e => setF(x => ({ ...x, dueOn: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
          <Field label="Repeats every" hint="months"><input type="number" min={1} max={60} value={f.everyMonths} onChange={e => setF(x => ({ ...x, everyMonths: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        </div>
        <Field label="Note"><textarea value={f.note} maxLength={1000} rows={3} onChange={e => setF(x => ({ ...x, note: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
        <Buttons busy={busy} error={error} onDelete={onDelete} what="renewal" />
      </form>
    </SidePanel>
  );
}

function DomainForm({ r, busy, error, onClose, onSave }: { r: RenewalDue; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const next = (() => { const d = new Date(`${r.dueOn}T12:00:00Z`); d.setUTCFullYear(d.getUTCFullYear() + 1); return d.toISOString().slice(0, 10); })();
  const [renewsOn, setRenewsOn] = useState(next);
  return (
    <SidePanel title={`${r.name} renewed`} onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave({ name: r.name, renewsOn }); }}>
        <Field label="Next renewal date"><input required type="date" value={renewsOn} onChange={e => setRenewsOn(e.target.value)} className={inputCls} style={inputStyle} /></Field>
        <Buttons busy={busy} error={error} what="" />
      </form>
    </SidePanel>
  );
}
