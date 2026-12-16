"use client";

// Apps development stage 5 (15 Dec 2026): bugs, feedback and support messages (from each app's public report
// form, the shared support mailbox, an email pasted in, or added here) and releases. The app's "Releases and
// feedback" tab, and the "Bugs and feedback" page across all apps (with the emails still to sort).
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ClipboardCopy, Check, Mail, Plus, Rocket } from "lucide-react";
import { fmtDate } from "@/lib/format";
import {
  REPORT_KINDS, ROAD_COLUMNS, dayText, reportKindLabel, reportOpen, reportStatusLabel,
  type DevAppView, type ReleaseView, type ReportView,
} from "@/lib/devAppsCore";
import { londonToday } from "@/lib/today";
import { SidePanel, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, inputCls, inputStyle, muted, bad, good } from "@/components/apps/AppsUi";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
  return json;
}
const KIND_STYLE: Record<string, { bg: string; fg: string }> = { bug: { bg: "#3A1A1A", fg: "#FFB4A8" }, feedback: { bg: "#123B2C", fg: "#7FE0A8" }, support: { bg: "#1A2466", fg: "#C9D2F0" } };
const SOURCE: Record<string, string> = { form: "report form", email: "support mailbox", pasted: "pasted email", hub: "added in the Hub", claude: "Claude", connector: "Claude in chat" };
const Chip = ({ children, bg, fg }: { children: React.ReactNode; bg: string; fg: string }) => <span className="px-2 py-0.5 text-[11px] font-bold rounded whitespace-nowrap" style={{ background: bg, color: fg }}>{children}</span>;
const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block text-sm"><span className="text-white font-semibold">{label}</span>{hint && <span className="text-xs ml-2" style={muted}>{hint}</span>}<div className="mt-1">{children}</div></label>
);

function ReportRow({ r, onOpen, showApp }: { r: ReportView; onOpen: () => void; showApp?: boolean }) {
  const k = KIND_STYLE[r.kind];
  return (
    <li className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
      <button type="button" onClick={onOpen} className="w-full text-left py-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
        {r.urgent && reportOpen(r.status) && <Chip bg="#4A1D12" fg="#FFB4A8"><AlertTriangle size={10} aria-hidden className="inline -mt-px" /> Urgent</Chip>}
        <Chip bg={k.bg} fg={k.fg}>{reportKindLabel(r.kind)}</Chip>
        {showApp && <span className="text-xs font-bold" style={{ color: "#C9D2F0" }}>{r.appName ?? "To sort"}</span>}
        <span className="text-white font-semibold flex-1 min-w-[12rem]" style={{ opacity: reportOpen(r.status) ? 1 : 0.65 }}>{r.title}</span>
        <span className="text-xs" style={muted}>{[r.fromName ?? r.fromEmail, fmtDate(r.createdAt), r.status !== "new" ? reportStatusLabel(r.status) : null, r.releaseVersion ? `in ${r.releaseVersion}` : null, r.roadmapTitle ? "on roadmap" : null].filter(Boolean).join(" · ")}</span>
      </button>
    </li>
  );
}

/** The side panel for one report: read it, and act on it. */
function ReportPanel({ r, apps, releases, canManage, busy, onAct, onClose }: {
  r: ReportView; apps?: DevAppView[]; releases?: ReleaseView[]; canManage: boolean; busy: boolean;
  onAct: (what: "patch" | "roadmap" | "delete", body?: Record<string, unknown>) => void; onClose: () => void;
}) {
  const [note, setNote] = useState(r.note ?? "");
  const [col, setCol] = useState("later");
  const open = reportOpen(r.status);
  return (
    <SidePanel title={r.title} onClose={onClose}>
      <div className="flex flex-wrap gap-1.5">
        <Chip bg={KIND_STYLE[r.kind].bg} fg={KIND_STYLE[r.kind].fg}>{reportKindLabel(r.kind)}</Chip>
        <Chip bg="#1A2466" fg="#C9D2F0">{reportStatusLabel(r.status)}</Chip>
        {r.urgent && <Chip bg="#4A1D12" fg="#FFB4A8">Urgent</Chip>}
      </div>
      <dl className="text-sm m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt style={muted}>From</dt><dd className="m-0 text-white">{r.fromName || r.fromEmail ? <>{r.fromName}{r.fromName && r.fromEmail ? " · " : ""}{r.fromEmail && <a href={`mailto:${r.fromEmail}?subject=${encodeURIComponent(`Re: ${r.title}`)}`} style={{ color: "#C9D2F0" }}>{r.fromEmail}</a>}</> : "—"}</dd>
        <dt style={muted}>Came in</dt><dd className="m-0 text-white">{fmtDate(r.createdAt)}, {SOURCE[r.source] ?? r.source}</dd>
        {r.pageUrl && <><dt style={muted}>Page</dt><dd className="m-0 break-all"><a href={r.pageUrl} target="_blank" rel="noreferrer" style={{ color: "#C9D2F0" }}>{r.pageUrl}</a></dd></>}
        {r.roadmapTitle && <><dt style={muted}>Roadmap</dt><dd className="m-0 text-white">{r.roadmapTitle}</dd></>}
        {r.releaseVersion && <><dt style={muted}>Fixed in</dt><dd className="m-0 text-white">{r.releaseVersion}</dd></>}
      </dl>
      {r.body && <pre className="whitespace-pre-wrap text-sm rounded-lg border p-3 m-0 max-h-80 overflow-auto font-sans" style={{ ...card, color: "#E6E9F7" }}>{r.body}</pre>}
      {canManage && (
        <div className="space-y-3">
          {apps && (
            <Field label="App" hint={r.appId ? undefined : "the Hub couldn't tell which app this email is for"}>
              <select value={r.appId ?? ""} disabled={busy} onChange={e => onAct("patch", { appId: e.target.value || null })} className={inputCls} style={inputStyle}>
                <option value="">To sort</option>
                {apps.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            {r.kind === "support" && <button type="button" disabled={busy || !r.appId} onClick={() => onAct("patch", { kind: "bug" })} className={btnSolid} style={btnSolidStyle}>Make it a bug</button>}
            {r.kind === "support" && <button type="button" disabled={busy || !r.appId} onClick={() => onAct("patch", { kind: "feedback" })} className={btnGhost} style={btnGhostStyle}>It&rsquo;s feedback</button>}
            {r.kind !== "support" && <select aria-label="Kind" value={r.kind} disabled={busy} onChange={e => onAct("patch", { kind: e.target.value })} className={btnGhost} style={btnGhostStyle}>{REPORT_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}</select>}
            <button type="button" disabled={busy} onClick={() => onAct("patch", { urgent: !r.urgent })} className={btnGhost} style={btnGhostStyle} aria-pressed={r.urgent}><AlertTriangle size={13} aria-hidden /> {r.urgent ? "Not urgent" : "Urgent"}</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {r.status === "new" && <button type="button" disabled={busy} onClick={() => onAct("patch", { status: "open" })} className={btnGhost} style={btnGhostStyle}>Open</button>}
            {open && <button type="button" disabled={busy} onClick={() => onAct("patch", { status: "fixed" })} className={btnGhost} style={btnGhostStyle}>Fixed</button>}
            {open && <button type="button" disabled={busy} onClick={() => onAct("patch", { status: "closed" })} className={btnGhost} style={btnGhostStyle}>Close</button>}
            {!open && <button type="button" disabled={busy} onClick={() => onAct("patch", { status: "open", releaseId: null })} className={btnGhost} style={btnGhostStyle}>Open again</button>}
          </div>
          {releases && releases.length > 0 && (
            <Field label="Fixed in">
              <select value={r.releaseId ?? ""} disabled={busy} onChange={e => onAct("patch", { releaseId: e.target.value || null })} className={inputCls} style={inputStyle}>
                <option value="">Not yet</option>
                {releases.map(x => <option key={x.id} value={x.id}>{x.version} ({dayText(x.releasedOn)})</option>)}
              </select>
            </Field>
          )}
          {!r.roadmapItemId && r.appId && (
            <div className="flex items-end gap-2">
              <Field label="To roadmap"><select value={col} onChange={e => setCol(e.target.value)} className={inputCls} style={inputStyle}>{ROAD_COLUMNS.filter(c => c.key !== "done").map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select></Field>
              <button type="button" disabled={busy} onClick={() => onAct("roadmap", { column: col })} className={btnGhost} style={btnGhostStyle}>Add to roadmap</button>
            </div>
          )}
          <Field label="Our note" hint="not seen by the sender"><textarea rows={3} value={note} onChange={e => setNote(e.target.value)} className={inputCls} style={inputStyle} /></Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || note === (r.note ?? "")} onClick={() => onAct("patch", { note })} className={btnGhost} style={btnGhostStyle}>Save note</button>
            <button type="button" disabled={busy} onClick={() => { if (confirm(`Remove "${r.title}"? This can't be undone.`)) onAct("delete"); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}>Remove</button>
          </div>
        </div>
      )}
    </SidePanel>
  );
}

function PasteForm({ busy, onSave }: { busy: boolean; onSave: (pasted: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(text); }}>
      <p className="text-sm m-0" style={muted}>Copy the email (with its From, To and Subject lines if you can) and paste it here. It comes in as a support message; then you can make it a bug.</p>
      <textarea required rows={14} value={text} onChange={e => setText(e.target.value)} className={`${inputCls} font-mono text-xs`} style={inputStyle} placeholder={"From: Sam Lee <sam@example.com>\nTo: support@ticketnest.uk\nSubject: Can't print my tickets\n\nHi, when I press Print…"} />
      <button type="submit" disabled={busy || !text.trim()} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Add the email"}</button>
    </form>
  );
}

function AddForm({ busy, onSave }: { busy: boolean; onSave: (b: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ kind: "bug", title: "", body: "", urgent: false });
  return (
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
      <Field label="Kind"><select value={f.kind} onChange={e => setF(x => ({ ...x, kind: e.target.value }))} className={inputCls} style={inputStyle}>{REPORT_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}</select></Field>
      <Field label="Title"><input required maxLength={160} value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
      <Field label="Details"><textarea rows={6} value={f.body} onChange={e => setF(x => ({ ...x, body: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
      <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.urgent} onChange={e => setF(x => ({ ...x, urgent: e.target.checked }))} /> Urgent</label>
      <button type="submit" disabled={busy || !f.title.trim()} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Add"}</button>
    </form>
  );
}

function ReleaseForm({ app, release, fixable, busy, onSave, onDelete }: { app: DevAppView; release: ReleaseView | null; fixable: ReportView[]; busy: boolean; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ version: release?.version ?? "", releasedOn: release?.releasedOn ?? londonToday(), notes: release?.notes.join("\n") ?? "" });
  const [fixes, setFixes] = useState<number[]>([]);
  const [whatsNew, setWhatsNew] = useState(false);
  return (
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(release ? f : { ...f, fixes, whatsNew }); }}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Version"><input required maxLength={30} value={f.version} onChange={e => setF(x => ({ ...x, version: e.target.value }))} className={inputCls} style={inputStyle} placeholder="v0.5" /></Field>
        <Field label="Went out"><input type="date" required value={f.releasedOn} onChange={e => setF(x => ({ ...x, releasedOn: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
      </div>
      <Field label="What changed" hint="one per line"><textarea required rows={6} value={f.notes} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} className={inputCls} style={inputStyle} placeholder={"Checkout takes card payments\nTickets email straight away"} /></Field>
      {!release && fixable.length > 0 && (
        <fieldset className="m-0 p-0 border-0">
          <legend className="text-sm font-semibold text-white mb-1">Fixed in this release</legend>
          <div className="max-h-48 overflow-auto space-y-1">
            {fixable.map(r => <label key={r.id} className="flex items-start gap-2 text-sm text-white"><input type="checkbox" className="mt-1" checked={fixes.includes(r.id)} onChange={e => setFixes(x => e.target.checked ? [...x, r.id] : x.filter(i => i !== r.id))} /> <span>{r.title} <span style={muted}>({reportKindLabel(r.kind).toLowerCase()})</span></span></label>)}
          </div>
        </fieldset>
      )}
      {!release && app.key === "psg-hub" && <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={whatsNew} onChange={e => setWhatsNew(e.target.checked)} /> Post it as a What&rsquo;s new note in the Hub</label>}
      {release?.releaseNoteId && <p className="text-xs m-0" style={muted}>Posted as a What&rsquo;s new note: changes here update it.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : release ? "Save" : "Add release"}</button>
        {onDelete && <button type="button" disabled={busy} onClick={() => { if (confirm(`Remove ${release?.version}? Its fixes go back to open${release?.releaseNoteId ? " and its What's new note is taken down" : ""}.`)) onDelete(); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}>Remove</button>}
      </div>
    </form>
  );
}

function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => void navigator.clipboard.writeText(url).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }).catch(() => {})} className={btnGhost} style={btnGhostStyle}>
      {done ? <><Check size={13} aria-hidden /> Copied</> : <><ClipboardCopy size={13} aria-hidden /> Copy link</>}
    </button>
  );
}

type Panel = { kind: "report"; id: number } | { kind: "paste" } | { kind: "add" } | { kind: "release"; id: number | null } | null;

/** The app's "Releases and feedback" tab. */
export function ReleasesTab({ app, initialReports, initialReleases, canManage, openId, origin }: { app: DevAppView; initialReports: ReportView[]; initialReleases: ReleaseView[]; canManage: boolean; openId?: number | null; origin: string }) {
  const [reports, setReports] = useState(initialReports);
  const [releases, setReleases] = useState(initialReleases);
  const [panel, setPanel] = useState<Panel>(openId && initialReports.some(r => r.id === openId) ? { kind: "report", id: openId } : null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/apps/dev/${app.key}`;
  async function reload() {
    const [a, b] = await Promise.all([call(`${base}/reports`, "GET"), call(`${base}/releases`, "GET")]);
    setReports(a.reports); setReleases(b.releases);
  }
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); await reload(); return true; } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); return false; } finally { setBusy(false); }
  }
  const open = reports.filter(r => reportOpen(r.status));
  const shown = showAll ? reports : open;
  const current = panel?.kind === "report" ? reports.find(r => r.id === panel.id) ?? null : null;
  const formUrl = `${origin}/app-report/${app.key}`;

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] items-start">
        <section className="rounded-xl border p-4" style={card} aria-label="Bugs and feedback">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h2 className="text-base font-bold text-white m-0">Bugs and feedback <span className="font-normal text-sm" style={muted}>{open.length} open{open.some(r => r.urgent) ? `, ${open.filter(r => r.urgent).length} urgent` : ""}</span></h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setShowAll(x => !x)} className={btnGhost} style={btnGhostStyle}>{showAll ? "Open only" : `Show all (${reports.length})`}</button>
              {canManage && <button type="button" onClick={() => setPanel({ kind: "paste" })} className={btnGhost} style={btnGhostStyle}><Mail size={13} aria-hidden /> From an email</button>}
              {canManage && <button type="button" onClick={() => setPanel({ kind: "add" })} className={btnSolid} style={btnSolidStyle}><Plus size={13} aria-hidden /> Add</button>}
            </div>
          </div>
          {shown.length === 0 ? <p className="text-sm m-0 pt-2" style={muted}>{showAll ? "Nothing yet." : "Nothing open."}</p> : <ul className="m-0 p-0 list-none">{shown.map(r => <ReportRow key={r.id} r={r} onOpen={() => setPanel({ kind: "report", id: r.id })} />)}</ul>}
        </section>
        <div className="space-y-4">
          <section className="rounded-xl border p-4 space-y-2" style={card} aria-label="Where reports come from">
            <h2 className="text-base font-bold text-white m-0">Where they come from</h2>
            <div className="text-sm"><span style={muted}>Report form for users: </span><a href={`/app-report/${app.key}`} target="_blank" rel="noreferrer" className="break-all" style={{ color: "#C9D2F0" }}>{formUrl.replace(/^https?:\/\//, "")}</a></div>
            <CopyLink url={formUrl} />
            <div className="text-sm pt-1"><span style={muted}>Support email: </span>{app.supportEmail ? <span className="text-white">{app.supportEmail}</span> : <span style={muted}>none set (Overview › Edit details)</span>}</div>
            <p className="text-xs m-0" style={muted}>Emails to it forward to the shared support mailbox, and come in here as support messages.</p>
          </section>
          <section className="rounded-xl border p-4" style={card} aria-label="Releases">
            <div className="flex items-center justify-between gap-2 mb-1">
              <h2 className="text-base font-bold text-white m-0 flex items-center gap-2"><Rocket size={15} aria-hidden /> Releases</h2>
              {canManage && <button type="button" onClick={() => setPanel({ kind: "release", id: null })} className={btnGhost} style={btnGhostStyle}><Plus size={13} aria-hidden /> New release</button>}
            </div>
            {releases.length === 0 ? <p className="text-sm m-0" style={muted}>No releases logged yet.</p> : (
              <ul className="m-0 p-0 list-none">
                {releases.map(x => (
                  <li key={x.id} className="py-2.5 border-t text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                    <div className="flex items-center gap-2">
                      <Chip bg="#123B2C" fg="#7FE0A8">{x.version}</Chip><span style={muted}>{dayText(x.releasedOn, true)}</span>
                      {x.releaseNoteId && <span className="text-xs" style={good}>What&rsquo;s new</span>}
                      {canManage && <button type="button" onClick={() => setPanel({ kind: "release", id: x.id })} className="ml-auto text-xs font-bold" style={{ color: "#C9D2F0" }}>Edit</button>}
                    </div>
                    <ul className="mt-1 mb-0 pl-4 text-white">{x.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                    {x.fixes.length > 0 && <p className="text-xs m-0 mt-1" style={muted}>Fixed: {x.fixes.map(f => f.title).join("; ")}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      {current && <ReportPanel r={current} releases={releases} canManage={canManage} busy={busy} onClose={() => setPanel(null)}
        onAct={(what, body) => void act(async () => {
          if (what === "patch") await call(`/api/apps/dev/reports/${current.id}`, "PATCH", body);
          else if (what === "roadmap") await call(`/api/apps/dev/reports/${current.id}/roadmap`, "POST", body);
          else { await call(`/api/apps/dev/reports/${current.id}`, "DELETE"); setPanel(null); }
        })} />}
      {panel?.kind === "paste" && <SidePanel title="From an email" onClose={() => setPanel(null)}>
        <PasteForm busy={busy} onSave={pasted => void act(async () => { const j = await call(`${base}/reports`, "POST", { pasted }); setPanel({ kind: "report", id: j.report.id }); })} />
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      </SidePanel>}
      {panel?.kind === "add" && <SidePanel title="Add a bug or feedback" onClose={() => setPanel(null)}>
        <AddForm busy={busy} onSave={b => void act(async () => { await call(`${base}/reports`, "POST", b); setPanel(null); })} />
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      </SidePanel>}
      {panel?.kind === "release" && (() => {
        const rel = panel.id ? releases.find(x => x.id === panel.id) ?? null : null;
        return <SidePanel title={rel ? `Release ${rel.version}` : "New release"} onClose={() => setPanel(null)}>
          <ReleaseForm app={app} release={rel} fixable={open.filter(r => r.kind !== "support")} busy={busy}
            onSave={b => void act(async () => { await call(rel ? `${base}/releases/${rel.id}` : `${base}/releases`, rel ? "PATCH" : "POST", b); setPanel(null); })}
            onDelete={rel ? () => void act(async () => { await call(`${base}/releases/${rel.id}`, "DELETE"); setPanel(null); }) : undefined} />
          {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        </SidePanel>;
      })()}
    </div>
  );
}

/** "Bugs and feedback" across every app, urgent first, with the emails still to sort. */
export function ReportsPage({ apps, initial, canManage, base }: { apps: DevAppView[]; initial: ReportView[]; canManage: boolean; base: string }) {
  const [reports, setReports] = useState(initial);
  const [panel, setPanel] = useState<Panel>(null);
  const [filter, setFilter] = useState<string>("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); setReports((await call("/api/apps/dev/reports", "GET")).reports); return true; } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); return false; } finally { setBusy(false); }
  }
  const toSort = reports.filter(r => r.appId == null);
  const filed = reports.filter(r => r.appId != null && (filter === "all" || (filter === "urgent" ? r.urgent : r.kind === filter)));
  const current = panel?.kind === "report" ? reports.find(r => r.id === panel.id) ?? null : null;
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Bugs and feedback</h1>
          <p className="text-sm m-0" style={muted}>Everything open across the apps: from each app&rsquo;s report form, the support mailbox and emails pasted in.</p>
        </div>
        {canManage && <button type="button" onClick={() => setPanel({ kind: "paste" })} className={btnGhost} style={btnGhostStyle}><Mail size={13} aria-hidden /> From an email</button>}
      </header>
      {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      {toSort.length > 0 && (
        <section className="rounded-xl border p-4" style={{ ...card, borderColor: "#5C4A1A" }} aria-label="To sort">
          <h2 className="text-base font-bold text-white m-0">To sort <span className="font-normal text-sm" style={muted}>emails the Hub couldn&rsquo;t match to an app: open one and pick its app</span></h2>
          <ul className="m-0 p-0 list-none">{toSort.map(r => <ReportRow key={r.id} r={r} onOpen={() => setPanel({ kind: "report", id: r.id })} />)}</ul>
        </section>
      )}
      <section className="rounded-xl border p-4" style={card} aria-label="Open across the apps">
        <div className="flex flex-wrap gap-1.5 mb-1">
          {[["all", "All"], ["urgent", "Urgent"], ["bug", "Bugs"], ["feedback", "Feedback"], ["support", "Support"]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k} className="px-3 py-1 text-xs font-bold rounded-full border" style={filter === k ? { background: "#C9D2F0", color: "#000C3B", borderColor: "#C9D2F0" } : { color: "#C9D2F0", borderColor: "var(--psg-card-border)" }}>{l}</button>
          ))}
        </div>
        {filed.length === 0 ? <p className="text-sm m-0 pt-2" style={muted}>Nothing open.</p> : <ul className="m-0 p-0 list-none">{filed.map(r => <ReportRow key={r.id} r={r} showApp onOpen={() => setPanel({ kind: "report", id: r.id })} />)}</ul>}
      </section>
      {current && (
        <ReportPanel r={current} apps={apps} canManage={canManage} busy={busy} onClose={() => setPanel(null)}
          onAct={(what, body) => void act(async () => {
            if (what === "patch") await call(`/api/apps/dev/reports/${current.id}`, "PATCH", body);
            else if (what === "roadmap") await call(`/api/apps/dev/reports/${current.id}/roadmap`, "POST", body);
            else { await call(`/api/apps/dev/reports/${current.id}`, "DELETE"); setPanel(null); }
          })} />
      )}
      {current?.appKey && <p className="text-xs m-0" style={muted}><Link href={`${base}/apps/app/${current.appKey}?tab=releases&report=${current.id}`} style={{ color: "#C9D2F0" }}>Open on {current.appName}&rsquo;s page →</Link></p>}
      {panel?.kind === "paste" && <SidePanel title="From an email" onClose={() => setPanel(null)}>
        <PasteForm busy={busy} onSave={pasted => void act(async () => { const j = await call("/api/apps/dev/reports", "POST", { pasted }); setPanel({ kind: "report", id: j.report.id }); })} />
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      </SidePanel>}
    </div>
  );
}
