"use client";

import { useEffect, useState } from "react";
import ExportMenu from "@/components/ExportMenu";
import Breakdowns from "./Breakdown";
import { exportSchedulePDF, exportScheduleXLSX } from "@/lib/exports";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { dayBit, indexOverrides, parseTimes, showsOn, showsText, weeklyShows, SHOW_KINDS, SHOW_LABEL, SHOW_SHORT, type Sched, type Show, type ShowKind, type Times } from "@/lib/performanceCore";
import { F, Modal, Btns, inp, inpStyle, fmtDate, fmtTime, sendJson, useList, type PerfOverride, type PerfSchedule, type TabProps } from "../shared";

type KeyDate = { id: number; type: string; label: string | null; startDate: string; endDate: string | null; notes: string | null };

const KEY_DATE_TYPES: { value: string; label: string }[] = [
  { value: "design_presentation", label: "Design Presentation" },
  { value: "pre_production", label: "Pre-Production" },
  { value: "first_rehearsal", label: "First Rehearsal" },
  { value: "rehearsal_period", label: "Rehearsal Period" },
  { value: "load_in", label: "Load In" },
  { value: "fit_up", label: "Fit Up" },
  { value: "technical_rehearsal", label: "Technical Rehearsal" },
  { value: "dress_rehearsal", label: "Dress Rehearsal" },
  { value: "preview", label: "Preview" },
  { value: "press_night", label: "Press Night" },
  { value: "performance", label: "Performance" },
  { value: "get_out", label: "Get Out" },
  { value: "other", label: "Other" },
];
const KEY_DATE_LABEL: Record<string, string> = Object.fromEntries(KEY_DATE_TYPES.map(t => [t.value, t.label]));

const EVENT_TYPES = ["Rehearsal", "Tech", "Dress Rehearsal", "Performance", "Meeting", "Workshop", "Other"];

const EVENT_COLORS: Record<string, string> = {
  Rehearsal: "bg-blue-900/70 text-blue-300",
  Tech: "bg-purple-900/70 text-purple-300",
  "Dress Rehearsal": "bg-indigo-900/70 text-indigo-300",
  Performance: "bg-green-900/70 text-green-300",
  Meeting: "bg-yellow-900/70 text-yellow-300",
  Workshop: "bg-orange-900/70 text-orange-300",
  Other: "bg-white/10 text-white/60",
};

export default function ScheduleTab({ prod, reload }: TabProps) {
  const id = String(prod.id);
  const BLANK_KD = { type: "first_rehearsal", label: "", startDate: "", endDate: "", notes: "" };
  const [keyDates, , reloadKeyDates] = useList<KeyDate>(`/api/productions/${id}/key-dates`);
  const [showKdForm, setShowKdForm] = useState(false);
  const [editKd, setEditKd] = useState<KeyDate | null>(null);
  const [kdForm, setKdForm] = useState(BLANK_KD);
  const [kdError, setKdError] = useState("");

  // Performance schedule
  const [perfSchedule, setPerfSchedule] = useState<PerfSchedule>(null);
  const [perfOverrides, setPerfOverrides] = useState<PerfOverride[]>([]);
  async function reloadPerfSchedule() {
    const data = await fetch(`/api/productions/${id}/performance-schedule`).then(r => r.json());
    setPerfSchedule(data.schedule ?? null);
    if (Array.isArray(data.overrides)) setPerfOverrides(data.overrides);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect -- load on mount
  useEffect(() => { reloadPerfSchedule(); }, [id]);

  const BLANK_EVENT = { title: "", type: "Rehearsal", startAt: "", endAt: "", location: "", notes: "" };
  const [showEventForm, setShowEventForm] = useState(false);
  const [eventForm, setEventForm] = useState(BLANK_EVENT);

  async function saveKd(e: React.FormEvent) {
    e.preventDefault();
    setKdError("");
    // Dates can't run backwards (8 Dec 2026); the server checks too
    if (kdForm.endDate && kdForm.startDate && kdForm.endDate < kdForm.startDate) { setKdError("The end date is before the start date"); return; }
    const r = editKd
      ? await sendJson(`/api/key-dates/${editKd.id}`, "PUT", kdForm)
      : await sendJson(`/api/productions/${id}/key-dates`, "POST", kdForm);
    if (!r.ok) { setKdError((await r.json().catch(() => ({}))).error ?? "Couldn't save"); return; }
    setShowKdForm(false);
    setEditKd(null);
    setKdForm(BLANK_KD);
    reloadKeyDates();
  }

  async function deleteKd(kdId: number) {
    await fetch(`/api/key-dates/${kdId}`, { method: "DELETE" });
    reloadKeyDates();
  }

  async function saveEvent(e: React.FormEvent) {
    e.preventDefault();
    await sendJson(`/api/productions/${id}/events`, "POST", eventForm);
    setShowEventForm(false);
    setEventForm(BLANK_EVENT);
    reload();
  }

  async function deleteEvent(eid: number) {
    if (!await confirmDialog("Delete this event?")) return;
    await fetch(`/api/events/${eid}`, { method: "DELETE" });
    reload();
  }

  return (
    <>
      <div className="space-y-6">

        {/* ── Key Dates ── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">Key Dates</h3>
            <button onClick={() => { setEditKd(null); setKdForm(BLANK_KD); setKdError(""); setShowKdForm(true); }}
              className="text-xs px-3 py-1.5 rounded border hover:bg-white/5 transition-colors"
              style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
              + Add Key Date
            </button>
          </div>

          {showKdForm && (
            <form onSubmit={saveKd} className="rounded-lg border p-4 mb-3 space-y-3" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-dark-bg)" }}>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Type</label>
                  <select required value={kdForm.type} onChange={e => setKdForm(f => ({ ...f, type: e.target.value }))} className={inp} style={inpStyle}>
                    {KEY_DATE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Custom label <span style={{ color: "var(--psg-muted)" }}>(optional)</span></label>
                  <input value={kdForm.label} onChange={e => setKdForm(f => ({ ...f, label: e.target.value }))} placeholder="e.g. Press Night — Lyttelton" className={inp} style={inpStyle} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Start date</label>
                  <input required type="date" value={kdForm.startDate} onChange={e => setKdForm(f => ({ ...f, startDate: e.target.value }))} className={inp} style={inpStyle} />
                </div>
                <div>
                  <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>End date <span style={{ color: "var(--psg-muted)" }}>(optional)</span></label>
                  <input type="date" min={kdForm.startDate || undefined} value={kdForm.endDate} onChange={e => setKdForm(f => ({ ...f, endDate: e.target.value }))} className={inp} style={inpStyle} />
                </div>
              </div>
              <div>
                <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Notes</label>
                <input value={kdForm.notes} onChange={e => setKdForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional notes" className={inp} style={inpStyle} />
              </div>
              {kdError && <p role="alert" className="text-sm text-red-400">{kdError}</p>}
              <div className="flex gap-2">
                <button type="submit" className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90" style={{ backgroundColor: "var(--psg-blue)" }}>
                  {editKd ? "Save" : "Add"}
                </button>
                <button type="button" onClick={() => { setShowKdForm(false); setEditKd(null); }} className="border px-4 py-2 rounded text-sm hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
              </div>
            </form>
          )}

          {keyDates.length === 0 && !showKdForm && (
            <p className="text-sm py-3" style={{ color: "var(--psg-muted)" }}>No key dates yet. Add milestones to show on the central calendar.</p>
          )}
          <div className="space-y-1.5">
            {keyDates.map(kd => (
              <div key={kd.id} className="rounded-lg border px-4 py-3 flex items-center gap-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-white">{kd.label || KEY_DATE_LABEL[kd.type] || kd.type}</span>
                    {kd.label && <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/50">{KEY_DATE_LABEL[kd.type]}</span>}
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>
                    {fmtDate(kd.startDate)}
                    {kd.endDate && kd.endDate.slice(0,10) !== kd.startDate.slice(0,10) && ` → ${fmtDate(kd.endDate)}`}
                    {kd.notes && ` · ${kd.notes}`}
                  </p>
                  {kd.endDate && kd.endDate.slice(0, 10) < kd.startDate.slice(0, 10) && <p className="text-xs mt-0.5 text-amber-300">The end is before the start: edit to fix the dates</p>}
                </div>
                <div className="flex gap-3 shrink-0">
                  <button onClick={() => { setEditKd(kd); setKdForm({ type: kd.type, label: kd.label ?? "", startDate: kd.startDate.slice(0,10), endDate: kd.endDate?.slice(0,10) ?? "", notes: kd.notes ?? "" }); setKdError(""); setShowKdForm(true); }}
                    className="text-xs hover:text-white transition-colors" style={{ color: "var(--psg-muted)" }}>Edit</button>
                  <button onClick={() => deleteKd(kd.id)} className="text-xs text-red-400 hover:text-red-300 transition-colors">Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Breakdown (17 Dec 2026): days × Morning / Afternoon / Evening / Overnight ── */}
        <Breakdowns productionId={prod.id} productionName={prod.name} logoUrl={prod.logoUrl} />

        {/* ── Performance Schedule ── */}
        {!prod.isTour && (
          <PerformanceSchedulePanel
            productionId={prod.id}
            productionName={prod.name}
            logoUrl={prod.logoUrl}
            openingNight={keyDates.find(k => k.type === "preview" || k.type === "press_night" || k.type === "performance")?.startDate ?? prod.startDate}
            closingNight={(() => {
              const getOut = keyDates.find(k => k.type === "get_out");
              if (getOut) return getOut.startDate;
              const perfsWithEnd = keyDates.filter(k => k.type === "performance" && k.endDate);
              if (perfsWithEnd.length > 0) return perfsWithEnd[perfsWithEnd.length - 1].endDate;
              const anyPerfs = keyDates.filter(k => k.type === "performance");
              if (anyPerfs.length > 0) return anyPerfs[anyPerfs.length - 1].startDate;
              return prod.endDate;
            })()}
            schedule={perfSchedule}
            overrides={perfOverrides}
            onSave={reloadPerfSchedule}
          />
        )}

        {/* ── Daily Schedule ── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">Daily Schedule</h3>
            <div className="flex gap-2">
              <ExportMenu actions={[
                { label: "Export PDF", onClick: () => exportSchedulePDF(prod.name, prod.events, prod.logoUrl) },
                { label: "Export Excel", onClick: () => void exportScheduleXLSX(prod.name, prod.events) },
              ]} />
              <button onClick={() => setShowEventForm(true)} className="text-xs px-3 py-1.5 rounded border hover:bg-white/5 transition-colors"
                style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
                + Add Event
              </button>
            </div>
          </div>
          {prod.events.length === 0 && <p className="text-sm py-3" style={{ color: "var(--psg-muted)" }}>No events yet.</p>}
          <div className="space-y-1.5">
            {prod.events.map((ev) => (
              <div key={ev.id} className="rounded-lg border px-4 py-3 flex items-start justify-between gap-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm text-white">{ev.title}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${EVENT_COLORS[ev.type] ?? "bg-white/10 text-white/60"}`}>{ev.type}</span>
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>
                    {fmtDate(ev.startAt)} · {fmtTime(ev.startAt)}–{fmtTime(ev.endAt)}
                    {ev.location && ` · ${ev.location}`}
                  </p>
                  {ev.notes && <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>{ev.notes}</p>}
                </div>
                <button onClick={() => deleteEvent(ev.id)} className="text-xs text-red-400 hover:text-red-300 shrink-0">Delete</button>
              </div>
            ))}
          </div>
        </div>
      </div>
      {showEventForm && (
        <Modal title="Add Event" onClose={() => setShowEventForm(false)}>
          <form onSubmit={saveEvent} className="space-y-3">
            <F label="Title *"><input required className={inp} style={inpStyle} value={eventForm.title} onChange={(e) => setEventForm((f) => ({ ...f, title: e.target.value }))} /></F>
            <F label="Type"><select className={inp} style={inpStyle} value={eventForm.type} onChange={(e) => setEventForm((f) => ({ ...f, type: e.target.value }))}>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></F>
            <div className="grid grid-cols-2 gap-3">
              <F label="Start *"><input required type="datetime-local" className={inp} style={inpStyle} value={eventForm.startAt} onChange={(e) => setEventForm((f) => ({ ...f, startAt: e.target.value }))} /></F>
              <F label="End *"><input required type="datetime-local" className={inp} style={inpStyle} value={eventForm.endAt} onChange={(e) => setEventForm((f) => ({ ...f, endAt: e.target.value }))} /></F>
            </div>
            <F label="Location"><input className={inp} style={inpStyle} value={eventForm.location} onChange={(e) => setEventForm((f) => ({ ...f, location: e.target.value }))} /></F>
            <F label="Notes"><textarea rows={2} className={inp} style={inpStyle} value={eventForm.notes} onChange={(e) => setEventForm((f) => ({ ...f, notes: e.target.value }))} /></F>
            <Btns onCancel={() => setShowEventForm(false)} />
          </form>
        </Modal>
      )}
    </>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Three-show days and show times (15 Dec 2026, Toby): Matinee, 2nd matinee and Evening rows, each with a
// time per weekday; click a date to change its shows or times just for that day.
const KIND_STYLE: Record<ShowKind, { on: string; text: string; pill: string }> = {
  matinee: { on: "#7c3aed", text: "#c4b5fd", pill: "rgba(124,58,237,0.4)" },
  matinee2: { on: "#c026d3", text: "#f0abfc", pill: "rgba(192,38,211,0.4)" },
  evening: { on: "var(--psg-blue)", text: "#93c5fd", pill: "rgba(59,130,246,0.4)" },
};
const timeInput: React.CSSProperties = { width: 62, fontSize: 10, padding: "2px 3px", borderRadius: 3, background: "rgba(255,255,255,0.06)", border: "1px solid var(--psg-card-border)", color: "#fff", colorScheme: "dark" };

function PerformanceSchedulePanel({
  productionId, productionName, logoUrl, openingNight, closingNight, schedule, overrides, onSave,
}: {
  productionId: number;
  productionName: string;
  logoUrl?: string | null;
  openingNight: string | null | undefined;
  closingNight: string | null | undefined;
  schedule: PerfSchedule;
  overrides: PerfOverride[];
  onSave: () => void;
}) {
  const fromProps = () => ({
    evening: schedule?.weekPattern ?? 0, matinee: schedule?.matineePattern ?? 0, matinee2: schedule?.matinee2Pattern ?? 0,
  } as Record<ShowKind, number>);
  const [patterns, setPatterns] = useState<Record<ShowKind, number>>(fromProps);
  const [times, setTimes] = useState<Times>(() => parseTimes(schedule?.showTimes));
  const [saving, setSaving] = useState(false);
  const [exportingCal, setExportingCal] = useState(false);
  const [editDay, setEditDay] = useState<string | null>(null);

  // Sync when the saved schedule changes (e.g. after a save) — adjusted during render rather than in an effect
  const savedKey = `${schedule?.weekPattern}|${schedule?.matineePattern}|${schedule?.matinee2Pattern}|${schedule?.showTimes}`;
  const [synced, setSynced] = useState(savedKey);
  if (synced !== savedKey) { setSynced(savedKey); setPatterns(fromProps()); setTimes(parseTimes(schedule?.showTimes)); }

  const hasBit = (pattern: number, bit: number) => !!(pattern & (1 << bit));
  const savedSched: Sched = { weekPattern: schedule?.weekPattern ?? 0, matineePattern: schedule?.matineePattern ?? 0, matinee2Pattern: schedule?.matinee2Pattern ?? 0, showTimes: schedule?.showTimes ?? null };
  const unsaved = JSON.stringify([patterns, times]) !== JSON.stringify([fromProps(), parseTimes(schedule?.showTimes)]);

  async function savePattern() {
    setSaving(true);
    try {
      await sendJson(`/api/productions/${productionId}/performance-schedule`, "PUT", { weekPattern: patterns.evening, matineePattern: patterns.matinee, matinee2Pattern: patterns.matinee2, showTimes: times });
    } catch {
      setSaving(false);
      return void alertDialog("Couldn't reach the Hub. Check your connection and try again.");
    }
    setSaving(false);
    onSave();
  }

  // Build calendar grid. Days follow the saved pattern, so the calendar matches what everyone else sees.
  // Dates are stepped as plain YYYY-MM-DD in UTC (15 Dec 2026): stepping local dates slipped a day when the
  // clocks went forward, putting every show from late March onto the wrong weekday.
  const startStr = openingNight ? openingNight.slice(0, 10) : null;
  const endStr = closingNight ? closingNight.slice(0, 10) : null;
  const ix = indexOverrides(overrides);
  const addDays = (d: string, n: number) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)).toISOString().slice(0, 10);

  type CalDay = { date: Date; dateStr: string; inRun: boolean; shows: Show[]; perf: boolean; matinee: boolean };
  const weeks: CalDay[][] = [];
  const now = new Date();
  if (startStr && endStr && /^\d{4}-\d{2}-\d{2}$/.test(startStr) && /^\d{4}-\d{2}-\d{2}$/.test(endStr)) {
    // Go back to Monday of opening week
    const startDay = new Date(`${startStr}T00:00:00Z`).getUTCDay(); // 0=Sun
    let cur = addDays(startStr, -(startDay === 0 ? 6 : startDay - 1));

    while (cur <= endStr || weeks.length === 0) {
      const week: CalDay[] = [];
      for (let d = 0; d < 7; d++) {
        const dateStr = cur;
        const inRun = dateStr >= startStr && dateStr <= endStr;
        const shows = inRun ? showsOn(dateStr, savedSched, ix) : [];
        week.push({ date: new Date(`${dateStr}T12:00:00`), dateStr, inRun, shows, perf: shows.some(x => x.kind === "evening"), matinee: shows.some(x => x.kind !== "evening") });
        cur = addDays(cur, 1);
      }
      weeks.push(week);
      if (cur > endStr) break;
    }
  }

  const all = weeks.flat().flatMap(d => d.shows);
  const count = (k: ShowKind) => all.filter(x => x.kind === k).length;
  const threeShowDays = weeks.flat().filter(d => d.shows.length >= 3).length;

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-white">Performance Schedule</h3>
        <div className="flex items-center gap-3">
        {all.length > 0 && (
          <span className="text-xs" style={{ color: "var(--psg-muted)" }}>
            {[`${all.length} performance${all.length !== 1 ? "s" : ""}`, count("evening") ? `${count("evening")} evening${count("evening") !== 1 ? "s" : ""}` : "",
              count("matinee") + count("matinee2") ? `${count("matinee") + count("matinee2")} matinee${count("matinee") + count("matinee2") !== 1 ? "s" : ""}` : "",
              threeShowDays ? `${threeShowDays} three-show day${threeShowDays !== 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ")}
          </span>
        )}
        {/* 10 Dec 2026: the run as a branded calendar PDF, for venues and the company */}
        {weeks.length > 0 && (
          <button type="button" disabled={exportingCal} title="Download the performance calendar as a PDF"
            onClick={async () => {
              setExportingCal(true);
              try {
                const { exportPerformanceCalendarPDF } = await import("@/lib/exports");
                await exportPerformanceCalendarPDF(productionName, weeks.map(w => w.map(d => ({ date: d.dateStr, inRun: d.inRun, evening: d.perf, matinee: d.matinee, shows: d.shows }))), logoUrl);
              } catch { await alertDialog("Couldn't make the PDF. Try again."); }
              finally { setExportingCal(false); }
            }}
            className="text-xs px-3 py-1.5 rounded border hover:bg-white/5 disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>↓ PDF</button>
        )}
        </div>
      </div>

      {/* Weekly pattern: days × Matinee / 2nd matinee / Evening, each with its time */}
      <div className="rounded-lg border p-4 mb-4" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)" }}>
        <div className="overflow-x-auto">
          <table className="text-xs border-collapse" style={{ minWidth: 520 }}>
            <thead>
              <tr>
                <th className="text-right pr-3 pb-1.5 font-normal" style={{ color: "var(--psg-muted)" }}></th>
                {DAYS.map(d => (
                  <th key={d} className="text-center pb-1.5 font-medium px-1" style={{ color: "var(--psg-muted)", minWidth: 66 }}>{d}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SHOW_KINDS.map(k => (
                <tr key={k}>
                  <td className="text-right pr-3 py-1 font-medium" style={{ color: KIND_STYLE[k].text, whiteSpace: "nowrap" }}>{SHOW_LABEL[k]}</td>
                  {DAYS.map((day, i) => {
                    const on = hasBit(patterns[k], i);
                    return (
                      <td key={day} className="text-center px-1 py-1" style={{ verticalAlign: "top" }}>
                        <button type="button" aria-pressed={on} aria-label={`${SHOW_LABEL[k]} on ${day}`}
                          onClick={() => setPatterns(p => ({ ...p, [k]: p[k] ^ (1 << i) }))}
                          className="w-9 h-7 rounded text-xs font-medium transition-colors"
                          style={on
                            ? { backgroundColor: KIND_STYLE[k].on, color: "#fff" }
                            : { backgroundColor: "rgba(255,255,255,0.05)", color: "var(--psg-muted)", border: "1px solid var(--psg-card-border)" }}>
                          {SHOW_SHORT[k]}
                        </button>
                        {on && (
                          <input type="time" aria-label={`${SHOW_LABEL[k]} time on ${day}`} value={times[k][i]} style={{ ...timeInput, display: "block", margin: "3px auto 0" }}
                            onChange={e => setTimes(t => ({ ...t, [k]: t[k].map((v, j) => (j === i ? e.target.value : v)) }))} />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs mt-2 mb-3" style={{ color: "var(--psg-muted)" }}>
          Turn on each show for the days it runs and give it a time. A three-show day has a matinee, a 2nd matinee and an evening.
          To change a single date, click it in the calendar below.
        </p>
        <button onClick={savePattern} disabled={saving || !unsaved}
          className="text-white text-xs px-3 py-1.5 rounded font-medium hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: "var(--psg-blue)" }}>
          {saving ? "Saving…" : unsaved ? "Save pattern" : "Pattern saved"}
        </button>
      </div>

      {/* Calendar grid */}
      {!weeks.length ? (
        <p className="text-sm py-2" style={{ color: "var(--psg-muted)" }}>
          Set an opening night and closing night in Key Dates to see the calendar.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="text-xs border-collapse w-full" style={{ minWidth: 420 }}>
            <thead>
              <tr>
                {DAYS.map(d => (
                  <th key={d} className="text-center pb-1.5 font-medium" style={{ color: "var(--psg-muted)", width: "14.28%" }}>{d}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week, wi) => (
                <tr key={wi}>
                  {week.map(({ date, dateStr, inRun, shows, perf, matinee }) => {
                    const hasOverride = ix.has(dateStr);
                    // Today (10 Dec 2026): ringed, with the date in a filled circle
                    const isToday = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
                    const what = shows.length ? showsText(shows) : "Dark";
                    return (
                      <td key={dateStr} className="p-0.5" style={{ verticalAlign: "top" }}>
                        <div
                          role={inRun ? "button" : undefined} tabIndex={inRun ? 0 : undefined}
                          className="rounded p-1 text-center transition-colors"
                          style={{
                            backgroundColor: !inRun ? "transparent"
                              : shows.length >= 3 ? "rgba(192,38,211,0.18)"
                              : perf && matinee ? "rgba(99,60,219,0.2)"
                              : perf ? "rgba(59,130,246,0.15)"
                              : matinee ? "rgba(124,58,237,0.15)"
                              : "rgba(255,255,255,0.03)",
                            border: inRun ? `1px solid ${shows.length >= 3 ? "rgba(192,38,211,0.45)" : perf ? "rgba(59,130,246,0.3)" : matinee ? "rgba(124,58,237,0.4)" : "var(--psg-card-border)"}` : "1px solid transparent",
                            opacity: !inRun ? 0.3 : 1,
                            cursor: inRun ? "pointer" : "default",
                            minHeight: 44,
                            ...(isToday ? { opacity: 1, boxShadow: "0 0 0 2px #f8fafc, 0 0 12px rgba(248,250,252,0.35)" } : {}),
                          }}
                          aria-current={isToday ? "date" : undefined}
                          aria-label={inRun ? `${dateStr}: ${what}. Change this date` : undefined}
                          onClick={() => inRun && setEditDay(dateStr)}
                          onKeyDown={e => { if (inRun && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setEditDay(dateStr); } }}
                          title={inRun ? `${isToday ? "Today · " : ""}${dateStr} · ${what}${hasOverride ? " (changed for this date)" : ""}` : undefined}
                        >
                          <div className="font-medium" style={{ color: shows.length ? "#fff" : "var(--psg-muted)" }}>
                            {isToday
                              ? <span className="inline-flex items-center justify-center rounded-full font-bold" style={{ width: 20, height: 20, background: "#f8fafc", color: "#0a1941" }}>{date.getDate()}</span>
                              : date.getDate()}
                          </div>
                          <div className="mt-0.5 flex flex-col gap-0.5 items-center">
                            {shows.map(x => (
                              <span key={x.kind} style={{ fontSize: 8, lineHeight: 1, padding: "1px 3px", borderRadius: 3, backgroundColor: KIND_STYLE[x.kind].pill, color: KIND_STYLE[x.kind].text, whiteSpace: "nowrap" }}>
                                {SHOW_SHORT[x.kind]}{x.time ? ` ${x.time}` : ""}
                              </span>
                            ))}
                          </div>
                          {hasOverride && (
                            <div className="mt-0.5 mx-auto w-1 h-1 rounded-full" style={{ backgroundColor: "#f59e0b" }} />
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs mt-2" style={{ color: "var(--psg-muted)" }}>
            Click a date to change its shows or times · <span style={{ color: KIND_STYLE.matinee.text }}>M</span> = matinee · <span style={{ color: KIND_STYLE.matinee2.text }}>M2</span> = 2nd matinee · <span style={{ color: KIND_STYLE.evening.text }}>E</span> = evening · <span style={{ color: "#f59e0b" }}>●</span> = changed for that date
          </p>
        </div>
      )}
      {editDay && (
        <DayShowsEditor productionId={productionId} date={editDay} sched={savedSched} shows={showsOn(editDay, savedSched, ix)} changed={ix.has(editDay)}
          onClose={() => setEditDay(null)} onSaved={() => { setEditDay(null); onSave(); }} />
      )}
    </div>
  );
}

/** One date's shows: each show on or off with its time; "Use the weekly pattern" clears the date's changes. */
function DayShowsEditor({ productionId, date, sched, shows, changed, onClose, onSaved }: {
  productionId: number; date: string; sched: Sched; shows: Show[]; changed: boolean; onClose: () => void; onSaved: () => void;
}) {
  const weekly = weeklyShows(sched, dayBit(date));
  const [want, setWant] = useState<Record<ShowKind, { on: boolean; time: string }>>(() => Object.fromEntries(SHOW_KINDS.map(k => {
    const x = shows.find(s => s.kind === k) ?? weekly.find(s => s.kind === k);
    return [k, { on: shows.some(s => s.kind === k), time: x?.time ?? "" }];
  })) as Record<ShowKind, { on: boolean; time: string }>);
  const [busy, setBusy] = useState(false);
  const long = new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  async function save(reset: boolean) {
    setBusy(true);
    try { await sendJson(`/api/productions/${productionId}/performance-schedule`, "PATCH", { date, shows: reset ? null : want }); }
    catch { setBusy(false); return void alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    onSaved();
  }
  return (
    <Modal title={long} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); void save(false); }} className="space-y-3">
        <p className="text-xs m-0" style={{ color: "var(--psg-muted)" }}>
          Weekly pattern for this day: {weekly.length ? showsText(weekly) : "dark"}. Changes here are for this date only.
        </p>
        {SHOW_KINDS.map(k => (
          <div key={k} className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm w-40" style={{ color: KIND_STYLE[k].text }}>
              <input type="checkbox" checked={want[k].on} onChange={e => setWant(w => ({ ...w, [k]: { ...w[k], on: e.target.checked } }))} />
              {SHOW_LABEL[k]}
            </label>
            <input type="time" aria-label={`${SHOW_LABEL[k]} time`} disabled={!want[k].on} value={want[k].time}
              onChange={e => setWant(w => ({ ...w, [k]: { ...w[k], time: e.target.value } }))}
              className={inp} style={{ ...inpStyle, width: 130, colorScheme: "dark", opacity: want[k].on ? 1 : 0.4 }} />
          </div>
        ))}
        <div className="flex flex-wrap gap-3 pt-2 items-center">
          <button type="submit" disabled={busy} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Save this date"}</button>
          {changed && <button type="button" disabled={busy} onClick={() => void save(true)} className="border px-4 py-2 rounded text-sm hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Use the weekly pattern</button>}
          <button type="button" onClick={onClose} className="text-sm underline" style={{ color: "var(--psg-muted)" }}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
