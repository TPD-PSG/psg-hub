"use client";

// Production schedules (11 Dec 2026, replacing call sheets). A show can have several, such as one
// per venue. Each day is a grid: time, action, crew numbers by role (changes: 2 brings two on, -1
// lets one go) and a note, with people on and hours per role worked out underneath.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { confirmDialog, alertDialog } from "@/components/Dialogs";
import ExportMenu from "@/components/ExportMenu";
import { useSession } from "next-auth/react";
import { F, Modal, Btns, inp, inpStyle, sendJson, type TabProps } from "../shared";
import { fmtDateTime } from "@/lib/format";
import { COLUMN_GROUPS, dayTotals, newId, standardColumns, type ScheduleColumn, type ScheduleRow } from "@/lib/scheduleGrid";

type Day = { id: number; date: string; noCalls: boolean; label: string | null; rows: ScheduleRow[]; extra: string | null };
/** Schedules in date order: by first day, then name; any with no days go last (Toby, 11 Dec). */
function byFirstDay<T extends { name: string; days: { date: string }[] }>(list: T[]): T[] {
  const first = (s: T) => s.days.reduce<string | null>((m, d) => (m == null || d.date < m ? d.date : m), null);
  return [...list].sort((a, b) => {
    const x = first(a), y = first(b);
    if (x !== y) return x == null ? 1 : y == null ? -1 : x < y ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

type Schedule = {
  id: number; name: string; venue: string | null; managerName: string | null; version: number; headerNotes: string | null;
  columns: ScheduleColumn[]; sentAt: string | null; changedSinceSent: boolean; nextVersion: number;
  lastSend: { sentAt: string; version: number; by: string | null; count: number; failed: number } | null;
  days: Day[];
};

const muted = { color: "var(--psg-muted)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const btn = "text-xs px-3 py-1.5 rounded border hover:bg-white/5 transition-colors disabled:opacity-50";
const btnStyle = { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" };
const cell = "w-full bg-transparent px-1.5 py-1 text-sm text-white focus:outline-none focus:bg-white/5 rounded";
const OFFLINE = "Couldn't reach the Hub. Check your connection and try again.";

const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const longDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const venueLabel = (v: { name: string; city: string | null }) => [v.name, v.city].filter(Boolean).join(", ");
const blankRow = (): ScheduleRow => ({ id: newId(), time: null, action: "", counts: {}, note: "" });
const hrs = (h: number) => (h ? (Number.isInteger(h) ? `${h}` : h.toFixed(1)) : "");

async function errorOf(res: Response, fallback: string) {
  return (await res.json().catch(() => ({}))).error ?? fallback;
}

export default function ProductionSchedulesTab({ prod }: TabProps) {
  const pid = prod.id;
  const [list, setList] = useState<Schedule[] | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [dayId, setDayId] = useState<number | null>(null);
  const [newForm, setNewForm] = useState<{ name: string; venue: string; managerName: string; from: string; to: string } | null>(null);
  const [details, setDetails] = useState<{ name: string; venue: string; managerName: string; version: string; headerNotes: string } | null>(null);
  const [cols, setCols] = useState<ScheduleColumn[] | null>(null);
  const [addDay, setAddDay] = useState<{ date: string; copyFrom: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [emailing, setEmailing] = useState(false);
  const [dup, setDup] = useState<{ name: string; venue: string; from: string; stop: string } | null>(null);
  // The venue directory and the show's tour stops, for the venue boxes and Duplicate
  const [venues, setVenues] = useState<{ id: number; name: string; city: string | null }[]>([]);
  const [stops, setStops] = useState<{ id: number; stopNumber: number; loadInDate: string | null; startDate: string | null; venue: { name: string; city: string | null } }[]>([]);
  useEffect(() => {
    fetch("/api/venues?list=1").then(r => (r.ok ? r.json() : [])).then(v => setVenues(Array.isArray(v) ? v : [])).catch(() => {});
    fetch(`/api/productions/${pid}/tour-stops`).then(r => (r.ok ? r.json() : [])).then(v => setStops(Array.isArray(v) ? v : [])).catch(() => {});
  }, [pid]);
  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const staff = role === "admin" || role === "member";

  const active = list?.find(s => s.id === activeId) ?? null;
  const [dragDay, setDragDay] = useState<number | null>(null);
  const [overDay, setOverDay] = useState<{ i: number; after: boolean } | null>(null);
  // The picked day, else the schedule's first
  const day = active?.days.find(d => d.id === dayId) ?? active?.days[0] ?? null;

  const reload = useCallback(async (select?: { schedule?: number; day?: number }) => {
    const data: Schedule[] = await fetch(`/api/productions/${pid}/production-schedules`).then(r => (r.ok ? r.json() : [])).catch(() => []);
    setList(data);
    setActiveId(prev => {
      const want = select?.schedule ?? prev;
      return want && data.some(s => s.id === want) ? want : byFirstDay(data)[0]?.id ?? null;
    });
    setDayId(prev => {
      const all = data.flatMap(s => s.days);
      const want = select?.day ?? prev;
      return want && all.some(d => d.id === want) ? want : null;
    });
  }, [pid]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the one load when the tab opens
  useEffect(() => { void reload(); }, [reload]);

  /** Keeps a saved day in the list without a full reload. */
  function patchDay(d: Day) {
    setList(l => l && l.map(s => (s.id !== active?.id ? s : { ...s, changedSinceSent: !!s.sentAt, nextVersion: s.sentAt ? s.version + 1 : s.version, days: s.days.map(x => (x.id === d.id ? d : x)) })));
  }

  async function createSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!newForm) return;
    setBusy("new");
    try {
      const res = await sendJson(`/api/productions/${pid}/production-schedules`, "POST", newForm);
      if (!res.ok) return void alertDialog(await errorOf(res, "The schedule couldn't be made"));
      const s: Schedule = await res.json();
      setNewForm(null);
      await reload({ schedule: s.id, day: s.days[0]?.id });
    } catch { alertDialog(OFFLINE); } finally { setBusy(null); }
  }

  async function saveSchedule(body: Record<string, unknown>) {
    if (!active) return false;
    try {
      const res = await sendJson(`/api/production-schedules/${active.id}`, "PUT", body);
      if (!res.ok) { alertDialog(await errorOf(res, "That didn't save")); return false; }
      const s: Schedule = await res.json();
      setList(l => l && l.map(x => (x.id === s.id ? s : x)));
      return true;
    } catch { alertDialog(OFFLINE); return false; }
  }

  async function deleteSchedule() {
    if (!active) return;
    if (!(await confirmDialog(`Delete the schedule "${active.name}" and all ${active.days.length} of its days? This can't be undone.`, { confirmLabel: "Delete", danger: true }))) return;
    const res = await fetch(`/api/production-schedules/${active.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return void alertDialog("The schedule couldn't be deleted");
    setActiveId(null); setDayId(null);
    await reload();
  }

  async function createDay(body: { date?: string; copyFrom?: number }) {
    if (!active) return;
    setBusy("day");
    try {
      const res = await sendJson(`/api/production-schedules/${active.id}/days`, "POST", body);
      if (!res.ok) return void alertDialog(await errorOf(res, "The day couldn't be added"));
      const d = await res.json();
      setAddDay(null);
      await reload({ schedule: active.id, day: d.id });
    } catch { alertDialog(OFFLINE); } finally { setBusy(null); }
  }

  async function deleteDay() {
    if (!day) return;
    if (!(await confirmDialog(`Delete ${longDay(day.date)} from this schedule? This can't be undone.`, { confirmLabel: "Delete", danger: true }))) return;
    const res = await fetch(`/api/production-schedule-days/${day.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return void alertDialog("The day couldn't be deleted");
    setDayId(null);
    await reload();
  }

  async function duplicate(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !dup) return;
    setBusy("dup");
    try {
      const res = await sendJson(`/api/production-schedules/${active.id}/duplicate`, "POST", { name: dup.name, venue: dup.venue, from: dup.from || undefined });
      if (!res.ok) return void alertDialog(await errorOf(res, "The schedule couldn't be copied"));
      const s: Schedule = await res.json();
      setDup(null);
      await reload({ schedule: s.id, day: s.days[0]?.id });
    } catch { alertDialog(OFFLINE); } finally { setBusy(null); }
  }

  async function importFile(file: File) {
    setBusy("import");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/productions/${pid}/production-schedules/import`, { method: "POST", body: fd });
      if (!res.ok) return void alertDialog(await errorOf(res, "That file couldn't be imported"));
      const d = await res.json();
      await reload({ schedule: d.schedule.id, day: d.schedule.days[0]?.id });
      alertDialog(`Imported "${d.schedule.name}": ${d.days} day${d.days === 1 ? "" : "s"} and ${d.schedule.columns.length} crew columns.${d.skipped.length ? ` Skipped: ${d.skipped.join("; ")}.` : ""} Check it over before sending.`);
    } catch { alertDialog(OFFLINE); } finally { setBusy(null); }
  }

  /** Drag a day chip: its contents take the date where it's dropped; the dates themselves stay put. */
  async function moveDay(from: number, to: number, after: boolean) {
    if (!active) return;
    const days = active.days;
    const rest = days.filter((_, j) => j !== from);
    let at = rest.findIndex(x => x.id === days[to].id);
    if (after) at++;
    const order = [...rest.slice(0, at), days[from], ...rest.slice(at)];
    if (order.every((x, j) => x.id === days[j].id)) return;
    const res = await sendJson(`/api/production-schedules/${active.id}/days`, "PUT", { order: order.map(x => x.id) });
    if (!res.ok) alertDialog(await errorOf(res, "The days didn't move"));
    await reload({ schedule: active.id, day: days[from].id });
  }

  async function download(kind: "pdf" | "xlsx", onlyDay?: number) {
    if (!active) return;
    try {
      const m = await import("@/lib/productionSchedulePdf");
      // One day still shows the whole schedule's roles, so every page matches
      const s = { ...active, columns: m.exportColumns(active), days: onlyDay ? active.days.filter(d => d.id === onlyDay) : active.days };
      if (kind === "pdf") await m.downloadSchedulePDF(prod.name, s, prod.logoUrl);
      else await m.downloadScheduleXLSX(prod.name, s, prod.logoUrl);
    } catch { alertDialog("Couldn't make the file. Try again."); }
  }

  if (list === null) return <p className="text-sm" style={muted}>Loading…</p>;

  return (
    <div className="space-y-4">
      {/* Schedules */}
      <div className="flex flex-wrap items-center gap-2">
        {byFirstDay(list).map(s => (
          <button key={s.id} onClick={() => { setActiveId(s.id); setDayId(null); }} className="px-3 py-1.5 rounded text-sm transition-colors"
            style={s.id === activeId ? { backgroundColor: "var(--psg-blue)", color: "#fff" } : { ...card, border: "1px solid var(--psg-card-border)", color: "var(--psg-text)" }}>
            {s.name}
          </button>
        ))}
        <button onClick={() => setNewForm({ name: "", venue: "", managerName: "", from: "", to: "" })} className="px-3 py-1.5 rounded text-sm border border-dashed hover:border-white/40" style={{ borderColor: "var(--psg-card-border)", ...muted }}>
          + New schedule
        </button>
        <label className={`px-3 py-1.5 rounded text-sm border border-dashed hover:border-white/40 cursor-pointer ${busy === "import" ? "opacity-50 pointer-events-none" : ""}`} style={{ borderColor: "var(--psg-card-border)", ...muted }}
          title="Bring in a schedule spreadsheet: a tab per day, with Action heading the column of what's happening">
          {busy === "import" ? "Importing…" : "Import Excel"}
          <input type="file" accept=".xlsx" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importFile(f); }} />
        </label>
      </div>

      {!active ? (
        <div className="rounded-lg border p-6 text-sm" style={{ ...card, ...muted }}>
          No production schedules yet. A schedule sets out each day hour by hour, with how many crew are needed in each role. Click <strong>+ New schedule</strong> to start one.
        </div>
      ) : (
        <>
          {/* Schedule header */}
          <div className="rounded-lg border p-4" style={card}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold">{active.name} <span className="text-xs font-normal ml-1 px-2 py-0.5 rounded" style={{ backgroundColor: "rgba(255,255,255,0.08)" }}>V{active.version}</span></h3>
                <div className="text-sm mt-0.5" style={muted}>
                  {[active.venue, active.managerName && `Production Manager: ${active.managerName}`, `${active.days.length} day${active.days.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
                </div>
                {active.lastSend && (
                  <div className="text-xs mt-1.5" style={{ color: active.changedSinceSent ? "#fbbf24" : "var(--psg-muted)" }}>
                    V{active.lastSend.version} sent {fmtDateTime(active.lastSend.sentAt)} to {active.lastSend.count} {active.lastSend.count === 1 ? "person" : "people"}
                    {active.lastSend.by ? ` by ${active.lastSend.by}` : ""}{active.lastSend.failed ? ` · ${active.lastSend.failed} failed` : ""}
                    {active.changedSinceSent && ` · changed since sent, next send is V${active.nextVersion}`}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <ExportMenu actions={[
                  { label: "PDF: whole schedule", onClick: () => void download("pdf") },
                  ...(day ? [{ label: `PDF: ${shortDay(day.date)} only`, onClick: () => void download("pdf", day.id) }] : []),
                  { label: "Excel: whole schedule", onClick: () => void download("xlsx") },
                ]} />
                {staff && <button className={btn} style={btnStyle} disabled={!active.days.length} onClick={() => setEmailing(true)}>Email</button>}
                <button className={btn} style={btnStyle} onClick={() => setDetails({ name: active.name, venue: active.venue ?? "", managerName: active.managerName ?? "", version: String(active.version), headerNotes: active.headerNotes ?? "" })}>Details and notes</button>
                <button className={btn} style={btnStyle} onClick={() => setCols(active.columns.map(c => ({ ...c })))}>Crew columns</button>
                <button className={btn} style={btnStyle} title="Copy this schedule, e.g. for the next venue on a tour" onClick={() => setDup({ name: `${active.name} (copy)`, venue: "", from: active.days[0]?.date ?? "", stop: "" })}>Duplicate</button>
                <button className={btn} style={{ ...btnStyle, color: "#f87171" }} onClick={deleteSchedule}>Delete</button>
              </div>
            </div>
            {active.headerNotes && (
              <ul className="mt-3 text-xs space-y-0.5 list-disc pl-4" style={muted}>
                {active.headerNotes.split("\n").filter(l => l.trim()).map((l, i) => <li key={i}>{l}</li>)}
              </ul>
            )}
          </div>

          {/* Days */}
          <div className="flex flex-wrap items-center gap-1.5">
            {active.days.map((d, i) => (
              <button key={d.id} onClick={() => setDayId(d.id)} className="px-2.5 py-1 rounded text-xs transition-colors"
                draggable={active.days.length > 1} title={active.days.length > 1 ? "Drag to move this day's schedule to another date" : undefined}
                onDragStart={e => { setDragDay(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(d.id)); }}
                onDragOver={e => {
                  if (dragDay == null) return;
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  const after = e.clientX > r.left + r.width / 2;
                  if (overDay?.i !== i || overDay.after !== after) setOverDay({ i, after });
                }}
                onDrop={e => { e.preventDefault(); if (dragDay != null && overDay) void moveDay(dragDay, overDay.i, overDay.after); setDragDay(null); setOverDay(null); }}
                onDragEnd={() => { setDragDay(null); setOverDay(null); }}
                style={{
                  ...(d.id === day?.id ? { backgroundColor: "var(--psg-blue)", color: "#fff" } : { border: "1px solid var(--psg-card-border)", color: d.noCalls ? "var(--psg-muted)" : "var(--psg-text)" }),
                  opacity: dragDay === i ? 0.4 : 1,
                  boxShadow: overDay?.i === i && dragDay !== i ? (overDay.after ? "3px 0 0 0 var(--psg-blue)" : "-3px 0 0 0 var(--psg-blue)") : undefined,
                }}>
                {shortDay(d.date)}{d.noCalls ? " · no calls" : ""}
              </button>
            ))}
            <button disabled={busy === "day"} onClick={() => setAddDay({ date: "", copyFrom: day ? String(day.id) : "" })} className="px-2.5 py-1 rounded text-xs border border-dashed hover:border-white/40 disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", ...muted }}>+ Add day</button>
          </div>

          {day ? (
            <DayEditor key={`${day.id}-${day.date}`} day={day} columns={active.columns} onSaved={patchDay} busy={busy === "day"}
              onCopyNext={() => {
                // The day after this one if it's free, else after the schedule's last day
                const next = new Date(Date.parse(`${day.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
                void createDay({ copyFrom: day.id, date: active.days.some(d => d.date === next) ? undefined : next });
              }} onDelete={deleteDay} />
          ) : (
            <p className="text-sm" style={muted}>{active.days.length ? "Pick a day." : "No days yet. Click + Add day."}</p>
          )}
        </>
      )}

      {newForm && (
        <Modal title="New production schedule" onClose={() => setNewForm(null)}>
          <form onSubmit={createSchedule} className="space-y-3">
            <F label="Name *"><input required className={inp} style={inpStyle} placeholder="e.g. Birmingham Rep fit-up" value={newForm.name} onChange={e => setNewForm(f => f && { ...f, name: e.target.value })} /></F>
            <div className="grid grid-cols-2 gap-3">
              <F label="First day"><input type="date" className={inp} style={inpStyle} value={newForm.from} onChange={e => setNewForm(f => f && { ...f, from: e.target.value })} /></F>
              <F label="Last day"><input type="date" className={inp} style={inpStyle} value={newForm.to} onChange={e => setNewForm(f => f && { ...f, to: e.target.value })} /></F>
            </div>
            <F label="Venue"><input list="ps-venues" className={inp} style={inpStyle} placeholder="Search the venue directory, or leave blank for the first day's venue" value={newForm.venue} onChange={e => setNewForm(f => f && { ...f, venue: e.target.value })} /></F>
            <F label="Production Manager"><input className={inp} style={inpStyle} placeholder="Name shown on the schedule" value={newForm.managerName} onChange={e => setNewForm(f => f && { ...f, managerName: e.target.value })} /></F>
            <p className="text-xs" style={muted}>The crew columns and standing notes come from this show&apos;s last schedule, or PSG&apos;s standard set. You can change them afterwards.</p>
            {busy === "new" ? <p className="text-sm" style={muted}>Making it…</p> : <Btns onCancel={() => setNewForm(null)} label="Create schedule" />}
          </form>
        </Modal>
      )}

      {details && active && (
        <Modal title="Schedule details" onClose={() => setDetails(null)}>
          <form onSubmit={async e => { e.preventDefault(); if (await saveSchedule({ ...details, version: Number(details.version) })) setDetails(null); }} className="space-y-3">
            <F label="Name *"><input required className={inp} style={inpStyle} value={details.name} onChange={e => setDetails(f => f && { ...f, name: e.target.value })} /></F>
            <F label="Venue"><input list="ps-venues" className={inp} style={inpStyle} placeholder="Search the venue directory" value={details.venue} onChange={e => setDetails(f => f && { ...f, venue: e.target.value })} /></F>
            <div className="grid grid-cols-2 gap-3">
              <F label="Production Manager"><input className={inp} style={inpStyle} value={details.managerName} onChange={e => setDetails(f => f && { ...f, managerName: e.target.value })} /></F>
              <F label="Version"><input type="number" min={1} max={999} className={inp} style={inpStyle} value={details.version} onChange={e => setDetails(f => f && { ...f, version: e.target.value })} /></F>
            </div>
            <F label="Standing notes (one per line)"><textarea rows={7} className={inp} style={inpStyle} value={details.headerNotes} onChange={e => setDetails(f => f && { ...f, headerNotes: e.target.value })} /></F>
            <p className="text-xs" style={muted}>The version goes up by itself when the schedule is emailed again after a change.</p>
            <Btns onCancel={() => setDetails(null)} />
          </form>
        </Modal>
      )}

      {cols && active && (
        <ColumnsEditor cols={cols} setCols={setCols} used={new Set(active.days.flatMap(d => d.rows.flatMap(r => Object.keys(r.counts))))}
          onCancel={() => setCols(null)} onSave={async next => { if (await saveSchedule({ columns: next })) setCols(null); }} />
      )}

      <datalist id="ps-venues">
        {venues.map(v => <option key={v.id} value={venueLabel(v)} />)}
      </datalist>

      {dup && active && (
        <Modal title={`Duplicate ${active.name}`} onClose={() => setDup(null)}>
          <form onSubmit={duplicate} className="space-y-3">
            <F label="Name *"><input required className={inp} style={inpStyle} value={dup.name} onChange={e => setDup(f => f && { ...f, name: e.target.value })} /></F>
            {stops.length > 0 && (
              <F label="Tour stop">
                <select className={inp} style={inpStyle} value={dup.stop} onChange={e => {
                  const st = stops.find(x => String(x.id) === e.target.value);
                  const first = (st?.loadInDate ?? st?.startDate)?.slice(0, 10);
                  setDup(f => f && { ...f, stop: e.target.value, ...(st ? { venue: venueLabel(st.venue), from: first ?? f.from, name: f.name.endsWith("(copy)") ? `${venueLabel(st.venue)}` : f.name } : {}) });
                }}>
                  <option value="">Pick a stop to fill in the venue and first day</option>
                  {stops.map(st => <option key={st.id} value={st.id}>Stop {st.stopNumber}: {venueLabel(st.venue)}{(st.loadInDate ?? st.startDate) ? ` (from ${shortDay((st.loadInDate ?? st.startDate)!.slice(0, 10))})` : ""}</option>)}
                </select>
              </F>
            )}
            <F label="Venue"><input list="ps-venues" className={inp} style={inpStyle} placeholder="Search the venue directory" value={dup.venue} onChange={e => setDup(f => f && { ...f, venue: e.target.value })} /></F>
            <F label="First day"><input type="date" className={inp} style={inpStyle} value={dup.from} onChange={e => setDup(f => f && { ...f, from: e.target.value })} /></F>
            <p className="text-xs" style={muted}>
              All {active.days.length} day{active.days.length === 1 ? "" : "s"} come across with their rows, crew numbers and notes, moved so they start on this date. The copy starts at version 1.
            </p>
            {busy === "dup" ? <p className="text-sm" style={muted}>Copying…</p> : <Btns onCancel={() => setDup(null)} label="Duplicate" />}
          </form>
        </Modal>
      )}

      {emailing && active && (
        <EmailSchedule schedule={active} productionName={prod.name} logoUrl={prod.logoUrl} onClose={() => setEmailing(false)} onSent={() => reload()} />
      )}

      {addDay && active && (
        <Modal title="Add a day" onClose={() => setAddDay(null)}>
          <form onSubmit={e => { e.preventDefault(); void createDay({ date: addDay.date || undefined, copyFrom: addDay.copyFrom ? Number(addDay.copyFrom) : undefined }); }} className="space-y-3">
            <F label="Date"><input type="date" className={inp} style={inpStyle} value={addDay.date} onChange={e => setAddDay(f => f && { ...f, date: e.target.value })} /></F>
            {!addDay.date && active.days.length > 0 && <p className="text-xs" style={muted}>Leave blank for the day after the last one.</p>}
            <F label="Start from">
              <select className={inp} style={inpStyle} value={addDay.copyFrom} onChange={e => setAddDay(f => f && { ...f, copyFrom: e.target.value })}>
                <option value="">A blank day</option>
                {active.days.map(d => <option key={d.id} value={d.id}>A copy of {shortDay(d.date)}</option>)}
              </select>
            </F>
            {busy === "day" ? <p className="text-sm" style={muted}>Adding…</p> : <Btns onCancel={() => setAddDay(null)} label="Add day" />}
          </form>
        </Modal>
      )}
    </div>
  );
}

// ── One day ──

function DayEditor({ day, columns, onSaved, onCopyNext, onDelete, busy }: {
  day: Day; columns: ScheduleColumn[]; onSaved: (d: Day) => void; onCopyNext: () => void; onDelete: () => void; busy: boolean;
}) {
  const [rows, setRows] = useState<ScheduleRow[]>(day.rows.length ? day.rows : [blankRow()]);
  const [noCalls, setNoCalls] = useState(day.noCalls);
  const [label, setLabel] = useState(day.label ?? "");
  const [extra, setExtra] = useState(day.extra ?? "");
  const [date, setDate] = useState(day.date);
  const [state, setState] = useState<"saved" | "unsaved" | "saving" | "error">("saved");
  const pending = useRef<Record<string, unknown> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedRef = useRef(onSaved);
  useEffect(() => { savedRef.current = onSaved; }, [onSaved]);

  // Saves a moment after the last change, and straight away when the day is left
  const flush = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const body = pending.current;
    if (!body) return;
    pending.current = null;
    setState("saving");
    try {
      const res = await sendJson(`/api/production-schedule-days/${day.id}`, "PUT", body);
      if (!res.ok) { setState("error"); alertDialog(await errorOf(res, "That didn't save")); return; }
      const saved = await res.json();
      savedRef.current({ ...saved });
      setState(pending.current ? "unsaved" : "saved");
    } catch { setState("error"); }
  }, [day.id]);
  useEffect(() => () => { void flush(); }, [flush]);

  function queue(body: Record<string, unknown>) {
    pending.current = { ...(pending.current ?? {}), ...body };
    setState("unsaved");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 700);
  }
  function setRowsAndSave(next: ScheduleRow[]) { setRows(next); queue({ rows: next }); }
  function editRow(i: number, patch: Partial<ScheduleRow>) { setRowsAndSave(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))); }
  function setCount(i: number, colId: string, raw: string) {
    const counts = { ...rows[i].counts };
    const n = Number(raw.trim());
    if (raw.trim() === "" || !Number.isInteger(n) || n === 0) delete counts[colId]; else counts[colId] = n;
    editRow(i, { counts });
  }
  function move(i: number, by: number) {
    const j = i + by;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRowsAndSave(next);
  }

  const totals = useMemo(() => dayTotals(rows, columns), [rows, columns]);
  const groups = useMemo(() => {
    const out: { group: string; span: number }[] = [];
    for (const c of columns) {
      const last = out[out.length - 1];
      if (last && last.group === c.group) last.span++; else out.push({ group: c.group, span: 1 });
    }
    return out;
  }, [columns]);
  const groupStart = new Set<string>(); // first column of each group gets a divider
  { let prev = ""; for (const c of columns) { if (c.group !== prev) groupStart.add(c.id); prev = c.group; } }
  const divider = (id: string) => (groupStart.has(id) ? { borderLeft: "2px solid var(--psg-card-border)" } : {});

  return (
    <div className="rounded-lg border" style={card}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
        <div className="flex flex-wrap items-center gap-3">
          <h4 className="font-semibold">{longDay(date)}</h4>
          <input type="date" aria-label="Move this day to another date" className="rounded px-2 py-1 text-xs text-white border" style={inpStyle} value={date}
            onChange={e => { if (e.target.value) { setDate(e.target.value); queue({ date: e.target.value }); } }} />
          <label className="flex items-center gap-1.5 text-xs" style={muted}>
            <input type="checkbox" checked={noCalls} onChange={e => { setNoCalls(e.target.checked); queue({ noCalls: e.target.checked }); }} /> No calls
          </label>
          <input className="rounded px-2 py-1 text-xs text-white border w-56" style={inpStyle} placeholder={noCalls ? "e.g. Bank holiday - no calls" : "Day title (optional), e.g. Tech day 1"}
            value={label} onChange={e => { setLabel(e.target.value); queue({ label: e.target.value }); }} />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: state === "error" ? "#f87171" : "var(--psg-muted)" }}>
            {state === "saving" ? "Saving…" : state === "unsaved" ? "Unsaved" : state === "error" ? "Not saved" : "Saved"}
          </span>
          <button className={btn} style={btnStyle} disabled={busy} onClick={async () => { await flush(); onCopyNext(); }} title="Add the day after as a copy of this one (or after the last day, if that day is taken)">Copy to next day</button>
          <button className={btn} style={{ ...btnStyle, color: "#f87171" }} onClick={onDelete}>Delete day</button>
        </div>
      </div>

      {noCalls ? (
        <p className="px-4 py-6 text-sm" style={muted}>{label || "No calls"} on this day.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="text-sm border-collapse min-w-full">
            <thead>
              <tr className="text-[11px]" style={muted}>
                <th colSpan={2} />
                {groups.map((g, i) => <th key={i} colSpan={g.span} className="px-1 pt-2 font-medium text-center whitespace-nowrap" style={{ borderLeft: "2px solid var(--psg-card-border)" }}>{g.group}</th>)}
                <th colSpan={2} />
              </tr>
              <tr className="text-[11px] border-b" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>
                <th className="text-left px-2 py-1 font-medium w-20">Time</th>
                <th className="text-left px-2 py-1 font-medium min-w-[16rem]">Action</th>
                {columns.map(c => <th key={c.id} className="px-0.5 py-1 font-medium text-center leading-tight w-12" style={divider(c.id)}>{c.label}</th>)}
                <th className="text-left px-2 py-1 font-medium min-w-[22rem]" style={{ borderLeft: "2px solid var(--psg-card-border)" }}>Notes</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className={`border-b ${r.time && i > 0 ? "border-t-2" : ""}`} style={{ borderColor: "rgba(255,255,255,0.05)" }}>
                  <td className="px-1"><TimeCell value={r.time} onChange={t => editRow(i, { time: t })} /></td>
                  <td className="px-1"><input aria-label="Action" className={cell} value={r.action} placeholder={i === 0 ? "e.g. Venue access" : ""} onChange={e => editRow(i, { action: e.target.value })} /></td>
                  {columns.map(c => (
                    <td key={c.id} className="px-0.5" style={divider(c.id)}>
                      <CountCell value={r.counts[c.id]} label={`${c.group} ${c.label}`} onChange={v => setCount(i, c.id, v)} />
                    </td>
                  ))}
                  <td className="px-1" style={{ borderLeft: "2px solid var(--psg-card-border)" }}><input aria-label="Note" className={cell} value={r.note} onChange={e => editRow(i, { note: e.target.value })} /></td>
                  <td className="px-1 whitespace-nowrap text-right">
                    <RowBtn label="Move up" onClick={() => move(i, -1)}>↑</RowBtn>
                    <RowBtn label="Move down" onClick={() => move(i, 1)}>↓</RowBtn>
                    <RowBtn label="Add a row below" onClick={() => setRowsAndSave([...rows.slice(0, i + 1), blankRow(), ...rows.slice(i + 1)])}>+</RowBtn>
                    <RowBtn label="Remove row" onClick={() => setRowsAndSave(rows.length > 1 ? rows.filter((_, j) => j !== i) : [blankRow()])}>✕</RowBtn>
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={columns.length + 4} className="px-2 py-1.5">
                  <button className="text-xs hover:underline" style={muted} onClick={() => setRowsAndSave([...rows, blankRow()])}>+ Add row</button>
                </td>
              </tr>
            </tbody>
            <tfoot className="text-xs" style={muted}>
              <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <td colSpan={2} className="px-2 py-1 text-right font-medium">People on (most at once)</td>
                {columns.map(c => <td key={c.id} className="text-center py-1" style={divider(c.id)}>{totals.byColumn[c.id]?.peak || ""}</td>)}
                <td colSpan={2} className="px-2" style={{ borderLeft: "2px solid var(--psg-card-border)" }}>{totals.peak ? `${totals.peak} in all` : ""}</td>
              </tr>
              <tr>
                <td colSpan={2} className="px-2 py-1 text-right font-medium">Hours (breaks included)</td>
                {columns.map(c => <td key={c.id} className="text-center py-1" style={divider(c.id)}>{hrs(totals.byColumn[c.id]?.hours ?? 0)}</td>)}
                <td colSpan={2} className="px-2" style={{ borderLeft: "2px solid var(--psg-card-border)" }}>{totals.hours ? `${hrs(totals.hours)} in all` : ""}</td>
              </tr>
            </tfoot>
          </table>
          <p className="px-4 py-2 text-xs" style={muted}>
            Numbers are changes at that time: <strong>2</strong> brings two people on, <strong>-1</strong> lets one go. A row with no time happens at the time above it. Anyone still on is let go at the last time of the day.
          </p>
        </div>
      )}

      <div className="px-4 pb-4 pt-2">
        <label className="block text-xs font-medium mb-1" style={muted}>Under the day: haulage, deliveries and anything else</label>
        <textarea rows={3} className={inp} style={inpStyle} placeholder={"e.g. 09:00 - SVL 2 - Lighting"} value={extra} onChange={e => { setExtra(e.target.value); queue({ extra: e.target.value }); }} />
      </div>
    </div>
  );
}

function RowBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className="text-xs w-5 h-5 rounded hover:bg-white/10" style={muted}>{children}</button>;
}

/** A time typed freely ("9", "0900", "9.30") and tidied to HH:MM when you leave the box. */
function TimeCell({ value, onChange }: { value: string | null; onChange: (t: string | null) => void }) {
  const [text, setText] = useState(value ?? "");
  const [was, setWas] = useState(value);
  if (was !== value) { setWas(value); setText(value ?? ""); } // changed from outside, e.g. rows moved
  return (
    <input aria-label="Time" className={`${cell} font-medium`} value={text} placeholder="--:--" inputMode="numeric"
      onChange={e => setText(e.target.value)}
      onBlur={() => {
        const raw = text.trim();
        const m = raw.match(/^(\d{1,2})(?:[:.]?(\d{2}))?$/);
        const t = !raw ? null : m && Number(m[1]) < 24 && Number(m[2] ?? 0) < 60 ? `${m[1].padStart(2, "0")}:${m[2] ?? "00"}` : value;
        setText(t ?? "");
        if (t !== value) onChange(t);
      }} />
  );
}

function CountCell({ value, label, onChange }: { value: number | undefined; label: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  const [was, setWas] = useState(value);
  if (was !== value) { setWas(value); setText(value == null ? "" : String(value)); }
  return (
    <input aria-label={label} className={`${cell} text-center ${value && value < 0 ? "text-red-300" : ""}`} value={text} inputMode="numeric"
      onChange={e => { const v = e.target.value; if (/^-?\d{0,3}$/.test(v)) { setText(v); if (v !== "-") onChange(v); } }} />
  );
}

// ── Crew columns ──

function ColumnsEditor({ cols: raw, setCols: setRaw, used, onCancel, onSave }: {
  cols: ScheduleColumn[]; setCols: (c: ScheduleColumn[]) => void; used: Set<string>; onCancel: () => void; onSave: (cols: ScheduleColumn[]) => void;
}) {
  // Each group kept together, in the order the groups first come, so the list reads as it prints
  const byGroup = (list: ScheduleColumn[]) => [...new Set(list.map(c => c.group))].flatMap(g => list.filter(c => c.group === g));
  const cols = byGroup(raw);
  const setCols = (next: ScheduleColumn[]) => setRaw(byGroup(next));
  const groups = [...new Set([...cols.map(c => c.group), ...COLUMN_GROUPS])];
  // Supplier names to pick from for the local crew group (Toby, 11 Dec)
  const [suppliers, setSuppliers] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/suppliers").then(r => (r.ok ? r.json() : [])).then((l: { name: string }[]) => setSuppliers([...new Set(l.map(x => x.name).filter(Boolean))])).catch(() => {});
  }, []);
  /** Renames a group for every role in it. */
  function renameGroup(from: string, to: string) { setCols(cols.map(c => (c.group === from ? { ...c, group: to } : c))); }
  const [armed, setArmed] = useState<number | null>(null); // the row whose handle is held
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<{ i: number; after: boolean } | null>(null);

  function edit(i: number, patch: Partial<ScheduleColumn>) { setCols(cols.map((c, j) => (j === i ? { ...c, ...patch } : c))); }
  function move(i: number, by: number) {
    const j = i + by;
    if (j < 0 || j >= cols.length) return;
    const next = [...cols];
    // At the edge of a group it steps into the next group, as its first (or last) role
    if (next[j].group !== next[i].group) next[i] = { ...next[i], group: next[j].group };
    else [next[i], next[j]] = [next[j], next[i]];
    setCols(next);
  }
  /** Drops the dragged row before or after row `to`, into that row's group. */
  function drop(from: number, to: number, after: boolean) {
    if (from === to) return;
    const moving = { ...cols[from], group: cols[to].group };
    const rest = cols.filter((_, j) => j !== from);
    let at = rest.findIndex(c => c.id === cols[to].id);
    if (after) at++;
    setCols([...rest.slice(0, at), moving, ...rest.slice(at)]);
  }
  function endDrag() { setDragging(null); setOver(null); setArmed(null); }
  async function remove(i: number) {
    const c = cols[i];
    if (used.has(c.id) && !(await confirmDialog(`${c.group}: ${c.label} has numbers on some days. Remove the column and those numbers?`, { confirmLabel: "Remove", danger: true }))) return;
    setCols(cols.filter((_, j) => j !== i));
  }
  return (
    <Modal title="Crew columns" onClose={onCancel}>
      <form onSubmit={e => { e.preventDefault(); onSave(cols.filter(c => c.label.trim())); }} className="space-y-3">
        <p className="text-xs" style={muted}>These are the roles across the top of every day of this schedule. Other schedules on the show keep their own. Drag a role by <span aria-hidden>⠿</span> to move it; dropped among another group&apos;s roles, it joins that group. Click a group&apos;s name to rename it, and set the local crew supplier beside Local Crew. Downloads show every role with a number on any day of the schedule, the same on every page.</p>
        <datalist id="ps-suppliers">{suppliers.map(n => <option key={n} value={n} />)}</datalist>
        <div className="max-h-[55vh] overflow-y-auto pr-1">
          {cols.map((c, i) => (
            <Fragment key={c.id}>
              {(i === 0 || cols[i - 1].group !== c.group) && <GroupHeading group={c.group} onRename={to => renameGroup(c.group, to)} />}
              <div
                draggable={armed === i}
                onDragStart={e => { setDragging(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.id); }}
                onDragOver={e => {
                  if (dragging == null) return;
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  const after = e.clientY > r.top + r.height / 2;
                  if (over?.i !== i || over.after !== after) setOver({ i, after });
                }}
                onDrop={e => { e.preventDefault(); if (dragging != null && over) drop(dragging, over.i, over.after); endDrag(); }}
                onDragEnd={endDrag}
                className="flex items-center gap-2 py-0.5"
                style={{
                  opacity: dragging === i ? 0.4 : 1,
                  boxShadow: over?.i === i && dragging !== i ? (over.after ? "0 2px 0 0 var(--psg-blue)" : "0 -2px 0 0 var(--psg-blue)") : undefined,
                }}>
                <span aria-label={`Drag ${c.label || "role"} to move it`} title="Drag to move" className="cursor-grab select-none px-1 text-base leading-none" style={muted}
                  onMouseDown={() => setArmed(i)} onMouseUp={() => { if (dragging == null) setArmed(null); }}>⠿</span>
                <select aria-label="Group" className="rounded px-2 py-1 text-sm text-white border w-44" style={inpStyle} value={c.group} onChange={e => edit(i, { group: e.target.value })}>
                  {groups.map(g => <option key={g}>{g}</option>)}
                </select>
                <input aria-label="Role" className="rounded px-2 py-1 text-sm text-white border flex-1" style={inpStyle} value={c.label} onChange={e => edit(i, { label: e.target.value })} />
                <RowBtn label="Move up" onClick={() => move(i, -1)}>↑</RowBtn>
                <RowBtn label="Move down" onClick={() => move(i, 1)}>↓</RowBtn>
                <RowBtn label="Remove" onClick={() => void remove(i)}>✕</RowBtn>
              </div>
            </Fragment>
          ))}
        </div>
        <div className="flex gap-3 text-xs">
          <button type="button" className="hover:underline" style={muted} onClick={() => setCols([...cols, { id: newId("c"), group: cols[cols.length - 1]?.group ?? COLUMN_GROUPS[0], label: "" }])}>+ Add column</button>
          <button type="button" className="hover:underline" style={muted} onClick={async () => { if (await confirmDialog("Put back PSG's standard columns? Numbers in columns that aren't in the standard set are dropped.")) setCols(standardColumns()); }}>Use the standard set</button>
        </div>
        <Btns onCancel={onCancel} />
      </form>
    </Modal>
  );
}

const LOCAL_CREW = /^local crew\s*(\((.*)\))?\s*$/i;

/** A group's name in the Crew columns window: click to rename; the local crew group also takes its supplier. */
function GroupHeading({ group, onRename }: { group: string; onRename: (to: string) => void }) {
  const local = group.match(LOCAL_CREW);
  const supplier = local && local[2] && local[2].toLowerCase() !== "supplier" ? local[2] : "";
  const [name, setName] = useState(group);
  const [sup, setSup] = useState(supplier);
  const [prev, setPrev] = useState(group);
  if (prev !== group) { setPrev(group); setName(group); setSup(supplier); }
  const commitName = () => { const t = name.trim(); if (t && t !== group) onRename(t.slice(0, 60)); else setName(group); };
  const commitSup = () => { const t = sup.trim().slice(0, 45); const to = `Local Crew (${t || "Supplier"})`; if (to !== group) onRename(to); };
  return (
    <div className="flex flex-wrap items-center gap-2 pt-3 pb-1">
      {local ? (
        <>
          <span className="text-xs font-semibold" style={muted}>Local Crew, supplier:</span>
          <input aria-label="Local crew supplier" list="ps-suppliers" placeholder="Supplier" className="rounded px-2 py-0.5 text-xs text-white border w-56" style={inpStyle}
            value={sup} onChange={e => setSup(e.target.value)} onBlur={commitSup}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); commitSup(); } }} />
        </>
      ) : (
        <input aria-label={`Group name: ${group}`} title="Click to rename this group" className="rounded px-1 py-0.5 text-xs font-semibold bg-transparent border border-transparent hover:border-white/20 focus:border-white/30 w-64" style={muted}
          value={name} onChange={e => setName(e.target.value)} onBlur={commitName}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); commitName(); } }} />
      )}
    </div>
  );
}

// ── Emailing ──

type Pick = { key: string; name: string; group: string; hasEmail: boolean; ticked: boolean };

function EmailSchedule({ schedule, productionName, logoUrl, onClose, onSent }: {
  schedule: Schedule; productionName: string; logoUrl: string | null; onClose: () => void; onSent: () => void;
}) {
  const [info, setInfo] = useState<{ version: number; mailReady: boolean; people: Pick[]; extra: string[] } | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [extra, setExtra] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetch(`/api/production-schedules/${schedule.id}/send`).then(async r => {
      if (!r.ok) { alertDialog(await errorOf(r, "Couldn't load who it can go to")); onClose(); return; }
      const d = await r.json();
      setInfo(d);
      setTicked(new Set((d.people as Pick[]).filter(p => p.ticked).map(p => p.key)));
      setExtra((d.extra as string[]).join("\n"));
    }).catch(() => { alertDialog(OFFLINE); onClose(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per schedule, not each time the page redraws
  }, [schedule.id]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!info) return;
    const emails = extra.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
    const count = ticked.size + emails.length;
    if (!count) return void alertDialog("Tick at least one person, or type an email address.");
    if (!(await confirmDialog(`Email version ${info.version} of "${schedule.name}" to ${count} ${count === 1 ? "person" : "people"}?`, { confirmLabel: "Send" }))) return;
    setSending(true);
    try {
      const { schedulePdfBase64 } = await import("@/lib/productionSchedulePdf");
      const pdf = await schedulePdfBase64(productionName, { ...schedule, version: info.version }, logoUrl);
      const res = await sendJson(`/api/production-schedules/${schedule.id}/send`, "POST", { pdf, version: info.version, to: [...ticked], extra: emails, message });
      const d = await res.json().catch(() => ({}));
      if (!res.ok && !d.sent) return void alertDialog(d.error ?? "The schedule couldn't be sent");
      const failed = (d.failed ?? []) as { name: string }[];
      onSent(); onClose();
      alertDialog(`Version ${d.version} sent to ${d.sent} ${d.sent === 1 ? "person" : "people"}.${failed.length ? ` Couldn't reach: ${failed.map(f => f.name).join(", ")}.` : ""}`);
    } catch { alertDialog(OFFLINE); } finally { setSending(false); }
  }

  const groups = info ? [...new Set(info.people.map(p => p.group))] : [];
  return (
    <Modal title={`Email ${schedule.name}`} onClose={onClose}>
      {!info ? <p className="text-sm" style={muted}>Loading…</p> : (
        <form onSubmit={send} className="space-y-3">
          <p className="text-sm" style={muted}>The whole schedule goes as a PDF, marked <strong>version {info.version}</strong>{info.version > schedule.version ? " because it has changed since it was last sent" : ""}.</p>
          {!info.mailReady && <p className="text-sm text-amber-300">Email isn&apos;t set up on this Hub, so it can&apos;t be sent from here. Download the PDF instead.</p>}
          <div className="max-h-[40vh] overflow-y-auto space-y-3 pr-1">
            {groups.map(g => (
              <div key={g}>
                <div className="text-xs font-semibold mb-1" style={muted}>{g}</div>
                {info.people.filter(p => p.group === g).map(p => (
                  <label key={p.key} className={`flex items-center gap-2 text-sm py-0.5 ${p.hasEmail ? "" : "opacity-50"}`}>
                    <input type="checkbox" disabled={!p.hasEmail} checked={ticked.has(p.key)}
                      onChange={e => setTicked(t => { const n = new Set(t); if (e.target.checked) n.add(p.key); else n.delete(p.key); return n; })} />
                    {p.name}{!p.hasEmail && <span className="text-xs" style={muted}> (no email)</span>}
                  </label>
                ))}
              </div>
            ))}
            {!groups.length && <p className="text-sm" style={muted}>Nobody on the show yet. Type email addresses below.</p>}
          </div>
          <F label="Other email addresses (e.g. the venue's technical manager)"><textarea rows={2} className={inp} style={inpStyle} value={extra} onChange={e => setExtra(e.target.value)} placeholder="One per line" /></F>
          <F label="Message (optional)"><textarea rows={2} className={inp} style={inpStyle} value={message} onChange={e => setMessage(e.target.value)} placeholder="e.g. Tech moved to Saturday" /></F>
          {sending ? <p className="text-sm" style={muted}>Sending…</p> : <Btns onCancel={onClose} label="Send" />}
        </form>
      )}
    </Modal>
  );
}
