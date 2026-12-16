"use client";

// Apps development stage 4 (15 Dec 2026): the dev schedule (apps down the side, weeks across; one block per app
// per week, solid = planned, dashed = pencilled; closed weeks greyed; PSG Hub freezes marked) and PSG Hub notices.
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Lock, Megaphone } from "lucide-react";
import {
  BLOCK_KINDS, DEFAULT_EMERGENCIES, addDays, dayText, mondayOf, noticeInWeek, noticeState, rangeText,
  type BlockKind, type BlockView, type ClosedWeekView, type DevAppView, type NoticeView, type WorkItemView,
} from "@/lib/devAppsCore";
import { AppIcon } from "@/components/apps/DevAppsViews";
import { AskClaude } from "@/components/apps/DevClaude";
import { SidePanel, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, inputCls, inputStyle, muted, bad } from "@/components/apps/AppsUi";
import { londonToday } from "@/lib/today";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
  return json;
}

type Sched = { weeks: string[]; blocks: BlockView[]; closed: ClosedWeekView[]; notices: NoticeView[] };
type Editing = { kind: "block"; app: DevAppView; week: string; block: BlockView | null } | { kind: "week"; week: string } | { kind: "notice"; notice: NoticeView | null } | null;
const WEEKS = 12;
/** Dark or white text, whichever reads better on the app's colour. */
function inkOn(hex: string | null): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return "#fff";
  const n = parseInt(m[1], 16), lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.18 ? "#0a193d" : "#fff";
}
const STATE_STYLE: Record<string, { label: string; bg: string; fg: string }> = {
  showing: { label: "Showing now", bg: "#2A2410", fg: "#F2C46B" },
  scheduled: { label: "Scheduled", bg: "#1A2466", fg: "#C9D2F0" },
  ended: { label: "Ended", bg: "#1A1F3D", fg: "#8F98C4" },
  cancelled: { label: "Taken down", bg: "#1A1F3D", fg: "#8F98C4" },
};

export function DevSchedule({ apps, initial, notices: firstNotices, canManage, base }: { apps: DevAppView[]; initial: Sched; notices: NoticeView[]; canManage: boolean; base: string }) {
  const [sched, setSched] = useState(initial);
  const [notices, setNotices] = useState(firstNotices);
  const [editing, setEditing] = useState<Editing>(null);
  const [onlyBusy, setOnlyBusy] = useState(false);
  const [drag, setDrag] = useState<BlockView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = londonToday();
  const thisWeek = mondayOf(today);

  async function load(from = sched.weeks[0]) {
    const [s, n] = await Promise.all([call(`/api/apps/dev/schedule?from=${from}&weeks=${WEEKS}`, "GET"), call("/api/apps/dev/notices", "GET")]);
    setSched(s); setNotices(n.notices);
  }
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); await load(); return true; } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); await load().catch(() => {}); return false; } finally { setBusy(false); }
  }
  const go = (weeks: number) => { setError(null); void load(addDays(sched.weeks[0], weeks * 7)).catch(e => setError(e.message)); };
  const blockAt = (appId: number, week: string) => sched.blocks.find(b => b.appId === appId && b.weekStart === week) ?? null;
  const closed = (week: string) => sched.closed.find(c => c.weekStart === week) ?? null;
  const freeze = (week: string) => sched.notices.find(n => noticeInWeek(n, week)) ?? null;
  const rows = onlyBusy ? apps.filter(a => sched.blocks.some(b => b.appId === a.id)) : apps;
  const focus = sched.blocks.filter(b => b.weekStart === thisWeek);
  const byId = new Map(apps.map(a => [a.id, a]));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Dev schedule</h1>
          <p className="text-sm m-0" style={muted}>Who gets the development time, week by week. One builder, so one main focus a week.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => go(-4)} className={btnGhost} style={btnGhostStyle} aria-label="Four weeks earlier"><ChevronLeft size={14} aria-hidden /></button>
          <button type="button" onClick={() => void load(thisWeek)} className={btnGhost} style={btnGhostStyle}>This week</button>
          <button type="button" onClick={() => go(4)} className={btnGhost} style={btnGhostStyle} aria-label="Four weeks later"><ChevronRight size={14} aria-hidden /></button>
          {canManage && <AskClaude scope="schedule" title="Ask Claude to plan the schedule" fromWeek={sched.weeks[0]} names={Object.fromEntries(apps.map(a => [a.key, a.name]))} onAdded={() => void load()} ghost
            presets={[
              { label: "Plan the next month", question: "Plan the next four weeks of development: which app gets each week, using the ready work and each app's Now items. Pencil in anything uncertain." },
              { label: "Plan the next eight weeks", question: "Plan the next eight weeks of development across the apps, keeping launches on target. Pencil in anything uncertain." },
            ]} />}
          <label className="text-sm flex items-center gap-1.5 ml-2" style={muted}><input type="checkbox" checked={onlyBusy} onChange={e => setOnlyBusy(e.target.checked)} /> Only apps with time booked</label>
        </div>
      </header>

      <section className="rounded-xl border px-4 py-3 flex flex-wrap gap-x-6 gap-y-1 text-sm" style={card} aria-label="This week">
        <span><span style={muted}>This week: </span>
          {closed(thisWeek) ? <strong className="text-white">closed{closed(thisWeek)!.reason ? ` (${closed(thisWeek)!.reason})` : ""}</strong>
            : focus.length ? focus.map((b, i) => <span key={b.id}>{i ? ", " : ""}<strong className="text-white">{byId.get(b.appId)?.name}</strong>{b.kind === "pencilled" ? <span style={muted}> (pencilled)</span> : null}</span>)
              : <span className="text-white">nothing booked</span>}
        </span>
        {(() => { const f = notices.find(n => noticeState(n, today) === "showing" || noticeState(n, today) === "scheduled"); return f ? <span><span style={muted}>Next PSG Hub notice: </span><strong className="text-white">{f.title}, {rangeText(f.startsOn, f.endsOn)}</strong></span> : null; })()}
      </section>

      {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}

      <div className="rounded-xl border overflow-x-auto" style={card}>
        <table className="w-full text-sm border-collapse" style={{ minWidth: 220 + WEEKS * 92 }}>
          <thead>
            <tr>
              <th scope="col" className="text-left px-3 py-2 font-semibold sticky left-0 z-10" style={{ ...muted, background: "var(--psg-card-bg)", width: 200 }}>App</th>
              {sched.weeks.map(w => {
                const c = closed(w), f = freeze(w);
                return (
                  <th key={w} scope="col" className="px-1 py-1.5 font-semibold text-center align-bottom" style={{ color: w === thisWeek ? "#fff" : "#AEB7E0", background: c ? "rgba(255,255,255,0.04)" : undefined, borderBottom: w === thisWeek ? "3px solid #C9D2F0" : "3px solid transparent" }}>
                    <button type="button" disabled={!canManage} onClick={() => setEditing({ kind: "week", week: w })} className="w-full text-center" title={canManage ? "Close or open this week" : undefined} style={{ cursor: canManage ? "pointer" : "default" }}>
                      <span className="block text-xs">{dayText(w)}</span>
                      {c && <span className="block text-[10px] font-bold mt-0.5" style={{ color: "#8F98C4" }}><Lock size={9} aria-hidden className="inline -mt-px" /> {c.reason ?? "Closed"}</span>}
                      {f && <span className="block text-[10px] font-bold mt-0.5 rounded px-1" style={{ background: "#2A2410", color: "#F2C46B" }} title={f.title}>Hub freeze</span>}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={WEEKS + 1} className="px-3 py-4" style={muted}>No time booked in these weeks.</td></tr>}
            {rows.map(app => (
              <tr key={app.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <th scope="row" className="text-left px-3 py-1.5 font-normal sticky left-0 z-10" style={{ background: "var(--psg-card-bg)" }}>
                  <Link href={`${base}/apps/app/${app.key}?tab=work`} className="flex items-center gap-2 no-underline text-white hover:underline"><AppIcon app={app} size={22} /><span className="truncate">{app.name}</span></Link>
                </th>
                {sched.weeks.map(w => {
                  const b = blockAt(app.id, w), c = closed(w);
                  const label = b ? `${app.name}, week of ${dayText(w)}: ${b.kind}${b.note ? `, ${b.note}` : ""}` : `${app.name}, week of ${dayText(w)}: free`;
                  return (
                    <td key={w} className="p-1 align-middle" style={{ background: c ? "rgba(255,255,255,0.04)" : undefined, height: 40 }}
                      onDragOver={e => { if (drag && canManage && !b) e.preventDefault(); }}
                      onDrop={e => { e.preventDefault(); const d = drag; setDrag(null); if (d) void act(() => call(`/api/apps/dev/schedule/blocks/${d.id}`, "PATCH", { app: app.key, weekStart: w })); }}>
                      <button type="button" aria-label={label} disabled={!canManage && !b} draggable={!!b && canManage}
                        onDragStart={() => b && setDrag(b)} onDragEnd={() => setDrag(null)}
                        onClick={() => canManage && setEditing({ kind: "block", app, week: w, block: b })}
                        className="w-full h-full rounded text-[11px] font-bold leading-tight px-1 truncate"
                        title={b ? [b.note, b.workTitle ? `Work: ${b.workTitle}` : null].filter(Boolean).join(" · ") || undefined : undefined}
                        style={b ? (b.kind === "planned"
                          ? { background: app.colour ?? "#3B5BDB", color: inkOn(app.colour ?? "#3B5BDB"), border: "1px solid transparent", minHeight: 30 }
                          : { background: "transparent", color: "#C9D2F0", border: `1.5px dashed ${app.colour ?? "#C9D2F0"}`, minHeight: 30 })
                          : { background: "transparent", border: "1px solid transparent", minHeight: 30, cursor: canManage ? "pointer" : "default" }}>
                        {b ? (b.note ?? b.workTitle ?? (b.kind === "planned" ? "Planned" : "Pencilled")) : ""}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs m-0" style={muted}>Solid = planned, dashed = pencilled. {canManage ? "Click a square to book time, drag a block to move it, click a week to close it." : ""}</p>

      <section className="rounded-xl border p-4 space-y-3" style={card} aria-label="PSG Hub notices">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white m-0 flex items-center gap-2"><Megaphone size={16} aria-hidden /> PSG Hub notices</h2>
            <p className="text-sm m-0" style={muted}>A band on Hub Home and the help pages for every Hub user, from its start date to its end date, and a post to the Teams channels on its first day.</p>
          </div>
          {canManage && <button type="button" onClick={() => setEditing({ kind: "notice", notice: null })} className={btnSolid} style={btnSolidStyle}><Plus size={14} aria-hidden /> New notice</button>}
        </div>
        {notices.length === 0 ? <p className="text-sm m-0" style={muted}>No notices yet.</p> : (
          <ul className="m-0 p-0 list-none">
            {notices.map(n => {
              const st = STATE_STYLE[noticeState(n, today)];
              return (
                <li key={n.id} className="py-2.5 border-t flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                  <span className="px-2 py-0.5 text-xs font-bold rounded" style={{ background: st.bg, color: st.fg }}>{st.label}</span>
                  <strong className="text-white">{n.title}</strong>
                  <span style={muted}>{rangeText(n.startsOn, n.endsOn)}{n.postTeams ? (n.teamsPostedAt ? " · posted to Teams" : " · Teams on its first day") : ""}</span>
                  {canManage && !n.cancelledAt && <button type="button" onClick={() => setEditing({ kind: "notice", notice: n })} className="ml-auto text-sm font-bold" style={{ color: "#C9D2F0" }}>Edit</button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {editing?.kind === "block" && (
        <SidePanel title={`${editing.app.name} · week of ${dayText(editing.week)}`} onClose={() => setEditing(null)}>
          <BlockForm app={editing.app} block={editing.block} closedWeek={closed(editing.week)} busy={busy}
            onSave={body => void act(() => call("/api/apps/dev/schedule", "POST", { app: editing.app.key, weekStart: editing.week, ...body })).then(ok => ok && setEditing(null))}
            onClear={() => void act(() => call("/api/apps/dev/schedule", "DELETE", { app: editing.app.key, weekStart: editing.week })).then(ok => ok && setEditing(null))} />
          {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        </SidePanel>
      )}
      {editing?.kind === "week" && (
        <SidePanel title={`Week of ${dayText(editing.week, true)}`} onClose={() => setEditing(null)}>
          <WeekForm closedWeek={closed(editing.week)} busy={busy}
            onSave={(isClosed, reason) => void act(() => call("/api/apps/dev/schedule/closed", "POST", { weekStart: editing.week, closed: isClosed, reason })).then(ok => ok && setEditing(null))} />
        </SidePanel>
      )}
      {editing?.kind === "notice" && (
        <SidePanel title={editing.notice ? "Change notice" : "New PSG Hub notice"} onClose={() => setEditing(null)}>
          <NoticeForm notice={editing.notice} busy={busy}
            onSave={body => void act(() => editing.notice ? call(`/api/apps/dev/notices/${editing.notice.id}`, "PATCH", body) : call("/api/apps/dev/notices", "POST", body)).then(ok => ok && setEditing(null))}
            onCancel={editing.notice ? () => void act(() => call(`/api/apps/dev/notices/${editing.notice!.id}`, "DELETE")).then(ok => ok && setEditing(null)) : undefined} />
          {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        </SidePanel>
      )}
    </div>
  );
}

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block text-sm"><span className="text-white font-semibold">{label}</span>{hint && <span className="text-xs ml-2" style={muted}>{hint}</span>}<div className="mt-1">{children}</div></label>
);

function BlockForm({ app, block, closedWeek, busy, onSave, onClear }: { app: DevAppView; block: BlockView | null; closedWeek: ClosedWeekView | null; busy: boolean; onSave: (b: Record<string, unknown>) => void; onClear: () => void }) {
  const [kind, setKind] = useState<BlockKind>(block?.kind ?? "planned");
  const [note, setNote] = useState(block?.note ?? "");
  const [workItemId, setWorkItemId] = useState(block?.workItemId ? String(block.workItemId) : "");
  const [work, setWork] = useState<WorkItemView[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/apps/dev/${app.key}/work`).then(r => r.json()).then(j => { if (live) setWork(Array.isArray(j?.items) ? j.items : []); }).catch(() => { if (live) setWork([]); });
    return () => { live = false; };
  }, [app.key]);
  const open = (work ?? []).filter(w => w.status !== "done" || String(w.id) === workItemId);
  return (
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave({ kind, note, workItemId: workItemId || null }); }}>
      {closedWeek && <p className="text-sm m-0" style={{ color: "#F2C46B" }}>This week is closed{closedWeek.reason ? ` (${closedWeek.reason})` : ""}. You can still book it.</p>}
      <fieldset className="flex gap-2 m-0 p-0 border-0">
        <legend className="text-sm font-semibold text-white mb-1">How sure</legend>
        {BLOCK_KINDS.map(k => (
          <label key={k.key} className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded border cursor-pointer" style={{ borderColor: kind === k.key ? "#C9D2F0" : "var(--psg-card-border)", color: "#fff" }}>
            <input type="radio" name="kind" value={k.key} checked={kind === k.key} onChange={() => setKind(k.key)} /> {k.label}
          </label>
        ))}
      </fieldset>
      <Field label="What it's for" hint="shown on the block"><input value={note} onChange={e => setNote(e.target.value)} maxLength={120} className={inputCls} style={inputStyle} placeholder="e.g. Checkout 1" /></Field>
      <Field label="Work item">
        <select value={workItemId} onChange={e => setWorkItemId(e.target.value)} className={inputCls} style={inputStyle}>
          <option value="">{work === null ? "Loading…" : "None"}</option>
          {open.map(w => <option key={w.id} value={w.id}>{w.title}</option>)}
        </select>
      </Field>
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : block ? "Save" : "Book this week"}</button>
        {block && <button type="button" disabled={busy} onClick={onClear} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}>Clear the week</button>}
      </div>
    </form>
  );
}

function WeekForm({ closedWeek, busy, onSave }: { closedWeek: ClosedWeekView | null; busy: boolean; onSave: (closed: boolean, reason: string) => void }) {
  const [reason, setReason] = useState(closedWeek?.reason ?? "");
  return (
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(true, reason); }}>
      <p className="text-sm m-0" style={muted}>A closed week has no development at all (a holiday, say). It shows greyed on the schedule.</p>
      <Field label="Why" hint="optional"><input value={reason} onChange={e => setReason(e.target.value)} maxLength={80} className={inputCls} style={inputStyle} placeholder="e.g. Christmas" /></Field>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{closedWeek ? "Save" : "Close this week"}</button>
        {closedWeek && <button type="button" disabled={busy} onClick={() => onSave(false, "")} className={btnGhost} style={btnGhostStyle}>Open it again</button>}
      </div>
    </form>
  );
}

function NoticeForm({ notice, busy, onSave, onCancel }: { notice: NoticeView | null; busy: boolean; onSave: (b: Record<string, unknown>) => void; onCancel?: () => void }) {
  const [f, setF] = useState({
    title: notice?.title ?? "PSG Hub: emergency fixes only",
    startsOn: notice?.startsOn ?? "", endsOn: notice?.endsOn ?? "",
    reason: notice?.reason ?? "",
    emergencies: (notice?.emergencies.length ? notice.emergencies : DEFAULT_EMERGENCIES).join("\n"),
    freeze: notice?.freeze ?? true, postTeams: notice?.postTeams ?? true,
  });
  const set = (k: "title" | "startsOn" | "endsOn" | "reason" | "emergencies") => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  return (
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
      <Field label="Title"><input required value={f.title} onChange={set("title")} maxLength={120} className={inputCls} style={inputStyle} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="From"><input type="date" required value={f.startsOn} onChange={set("startsOn")} className={inputCls} style={inputStyle} /></Field>
        <Field label="To" hint="included"><input type="date" required value={f.endsOn} min={f.startsOn || undefined} onChange={set("endsOn")} className={inputCls} style={inputStyle} /></Field>
      </div>
      <Field label="Why" hint="optional"><textarea rows={2} value={f.reason} onChange={set("reason")} maxLength={600} className={inputCls} style={inputStyle} placeholder="e.g. Building Ticketnest checkout: only emergencies on the Hub." /></Field>
      <Field label="Still counts as an emergency" hint="one per line"><textarea rows={4} value={f.emergencies} onChange={set("emergencies")} className={inputCls} style={inputStyle} /></Field>
      <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.postTeams} onChange={e => setF(x => ({ ...x, postTeams: e.target.checked }))} /> Post to the Teams channels on its first day</label>
      <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.freeze} onChange={e => setF(x => ({ ...x, freeze: e.target.checked }))} /> Show as a PSG Hub freeze on the dev schedule</label>
      {f.startsOn && f.endsOn && f.endsOn >= f.startsOn && (
        <div className="rounded-lg border px-3 py-2 text-xs" style={{ background: "#2A2410", color: "#F7E3B5", borderColor: "#5C4A1A" }} aria-label="Preview">
          <strong>{f.title}</strong> · {rangeText(f.startsOn, f.endsOn)}.{f.reason ? ` ${f.reason}` : ""}{f.emergencies.trim() ? ` Still an emergency: ${f.emergencies.split("\n").map(x => x.trim()).filter(Boolean).join(", ").toLowerCase()}.` : ""}
        </div>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : notice ? "Save" : "Set up the notice"}</button>
        {onCancel && <button type="button" disabled={busy} onClick={() => { if (confirm("Take this notice down? It stops showing straight away.")) onCancel(); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}>Take it down</button>}
      </div>
    </form>
  );
}

/** The band on All apps: this week's dev focus and the next PSG Hub freeze. */
export function FocusBand({ focus, base }: { focus: { closed: { reason: string | null } | null; focus: { key: string; name: string; pencilled: boolean; note: string | null }[]; freeze: NoticeView | null }; base: string }) {
  return (
    <section className="rounded-xl border px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm" style={card} aria-label="Dev focus">
      <span><span style={muted}>Dev focus this week: </span>
        {focus.closed ? <strong className="text-white">closed{focus.closed.reason ? ` (${focus.closed.reason})` : ""}</strong>
          : focus.focus.length ? focus.focus.map((f, i) => <span key={f.key}>{i ? ", " : ""}<Link href={`${base}/apps/app/${f.key}`} className="font-bold text-white no-underline hover:underline">{f.name}</Link>{f.note ? <span style={muted}> ({f.note})</span> : null}{f.pencilled ? <span style={muted}> pencilled</span> : null}</span>)
            : <span className="text-white">nothing booked</span>}
      </span>
      {focus.freeze && <span><span style={muted}>Next PSG Hub freeze: </span><strong className="text-white">{rangeText(focus.freeze.startsOn, focus.freeze.endsOn)}</strong></span>}
      <Link href={`${base}/apps/schedule`} className="ml-auto font-bold no-underline" style={{ color: "#C9D2F0" }}>Dev schedule →</Link>
    </section>
  );
}
