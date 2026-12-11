"use client";
// A crew job's crew, day by day (8 Dec 2026), like Flex's subtotals: a heading for each day with its
// date and times, its crew lines under it, and the day's total. "+ Add day" starts the next day as a
// copy of the last one (roles, people, times and rates), to change what's different. ▲ ▼ reorder a day's lines.
import { useState, type CSSProperties } from "react";
import { input, muted } from "@/lib/twsUi";
import { addDays, gbp } from "./format";
import { dayHeading } from "@/lib/hirePdf";
import { CREW_ACTIVITIES, dayUnitsFor, hoursBetween as hoursOf } from "@/lib/crewLines";
import CrewLineRow, { blankCrewLine, chargeQty, type CrewRatePick } from "./CrewLineRow";
import type { ChargeForm } from "./SectionsEditor";
import type { LineCap } from "./CrewCapacity";

export default function CrewDays({ charges, rates, firstDay, onChange, capOf }: { charges: ChargeForm[]; rates: CrewRatePick[]; firstDay: string; onChange: (charges: ChargeForm[]) => void; capOf?: (c: ChargeForm) => LineCap | null }) {
  // The days in order, each with its lines (by their place in the charges)
  const days = [...new Set(charges.filter(c => c.crew).map(c => c.crew!.date || firstDay))].sort();
  const linesOn = (d: string) => charges.map((c, i) => ({ c, i })).filter(x => x.c.crew && (x.c.crew.date || firstDay) === d);
  const patch = (i: number, p: Partial<ChargeForm>) => onChange(charges.map((c, j) => (j === i ? { ...c, ...p } : c)));
  // A change to the day's date, times or what they're doing goes to every line on it; new times work
  // out each line's days charged again (½ up to 5 hours, 1 up to 10, 1½ up to 15), to type over if need be
  const setDay = (d: string, p: { date?: string; start?: string; end?: string; activity?: string }) => {
    const on = new Set(linesOn(d).map(x => x.i));
    onChange(charges.map((c, j) => {
      if (!on.has(j) || !c.crew) return c;
      const crew = { ...c.crew, ...p };
      // An hourly line's day price follows its hours
      const h = hoursOf(crew.start, crew.end);
      if (p.start !== undefined || p.end !== undefined) crew.units = String(dayUnitsFor(h));
      return crew.unit === "hour" && h ? { ...c, crew, unitPrice: c.crew.rate ? String(r2(Number(crew.rate) * h)) : c.unitPrice, unitCost: c.crew.pay ? String(r2(Number(crew.pay) * h)) : c.unitCost } : { ...c, crew };
    }));
  };
  const addDay = () => {
    const last = days.at(-1);
    if (!last) { onChange([...charges, blankCrewLine(null, firstDay)]); return; }
    const next = addDays(last, 1);
    const copy = linesOn(last).map(({ c }) => ({ ...c, crew: { ...c.crew!, date: next } }));
    onChange([...charges, ...copy]);
  };
  // Reorder (11 Dec 2026): swap a line with the one above or below it on the same day. The charges are
  // saved in this order, so the quote and the crew sheet follow it.
  const move = (d: string, i: number, by: -1 | 1) => {
    const on = linesOn(d).map(x => x.i), at = on.indexOf(i), j = on[at + by];
    if (j === undefined) return;
    const next = [...charges];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const removeDay = (d: string) => { const on = new Set(linesOn(d).map(x => x.i)); onChange(charges.filter((_, j) => !on.has(j))); };
  const small = { ...input, padding: "4px 6px" };
  return (
    <div className="flex flex-col gap-3" aria-label="Crew, day by day">
      {days.map(d => {
        const ls = linesOn(d), first = ls[0]?.c.crew;
        const total = ls.reduce((a, { c }) => a + chargeQty(c) * (Number(c.unitPrice) || 0), 0);
        const same = (k: "start" | "end") => (ls.every(x => x.c.crew![k] === first?.[k]) ? first?.[k] ?? "" : "");
        return (
          <section key={d} className="flex flex-col gap-1" style={{ border: "1px solid var(--tws-line)", padding: 10 }} aria-label={dayHeading(d)}>
            <div className="flex gap-2 items-center flex-wrap" style={{ background: "var(--tws-tint)", margin: -10, marginBottom: 4, padding: "6px 10px" }}>
              <strong className="text-sm min-w-[130px]">{dayHeading(d)}</strong>
              <label className="flex items-center gap-1 text-xs" style={muted}>date<DayDate label={`${dayHeading(d)} date`} style={{ ...small, width: 140 }} value={d} onSave={v => setDay(d, { date: v })} /></label>
              <label className="flex items-center gap-1 text-xs" style={muted}>start<input aria-label={`${dayHeading(d)} start`} type="time" style={{ ...small, width: 96 }} value={same("start")} onChange={e => setDay(d, { start: e.target.value })} /></label>
              <label className="flex items-center gap-1 text-xs" style={muted}>finish<input aria-label={`${dayHeading(d)} finish`} type="time" style={{ ...small, width: 96 }} value={same("end")} onChange={e => setDay(d, { end: e.target.value })} /></label>
              <label className="flex items-center gap-1 text-xs" style={muted}>doing<DayText label={`${dayHeading(d)}: what they're doing`} list="crew-day-activities" style={{ ...small, width: 130 }} value={ls.every(x => x.c.crew!.activity === first?.activity) ? first?.activity ?? "" : ""} placeholder="e.g. Load in" onSave={v => setDay(d, { activity: v })} /></label>
              <button type="button" className="text-xs font-semibold ml-auto" style={{ color: "var(--tws-bad-ink)" }} onClick={() => removeDay(d)}>Remove day</button>
            </div>
            {ls.map(({ c, i }, n) => (
              <div key={i} className="flex gap-1.5 items-start">
                <div className="flex flex-col gap-0.5 pt-1" role="group" aria-label={`Move ${c.crew?.role || "this line"}`}>
                  <button type="button" aria-label={`Move ${c.crew?.role || "this line"} up`} title="Move up" disabled={n === 0} onClick={() => move(d, i, -1)}
                    className="text-xs leading-none px-1.5 py-1 disabled:opacity-25" style={{ border: "1px solid var(--tws-line)" }}>▲</button>
                  <button type="button" aria-label={`Move ${c.crew?.role || "this line"} down`} title="Move down" disabled={n === ls.length - 1} onClick={() => move(d, i, 1)}
                    className="text-xs leading-none px-1.5 py-1 disabled:opacity-25" style={{ border: "1px solid var(--tws-line)" }}>▼</button>
                </div>
                <div className="flex-1 min-w-0">
                  <CrewLineRow c={c} rates={rates} listId={`crew-roles-d-${i}`} showDate={false} showDays={false} showTimes={false} cap={capOf?.(c)} onChange={p => patch(i, p)} onRemove={() => onChange(charges.filter((_, j) => j !== i))} />
                </div>
              </div>
            ))}
            <div className="flex gap-3 items-center">
              <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}
                onClick={() => onChange([...charges, blankCrewLine(null, d, { ...first!, role: "", people: "1", rate: "", pay: "" })])}>+ Add crew to this day</button>
              <span className="ml-auto text-sm font-bold">{dayHeading(d)} total {gbp(total)}</span>
            </div>
          </section>
        );
      })}
      <datalist id="crew-day-activities">{CREW_ACTIVITIES.map(a => <option key={a} value={a} />)}</datalist>
      <button type="button" className="self-start text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={addDay}>
        {days.length ? "+ Add day (copies the last day's crew)" : "+ Add day"}</button>
    </div>
  );
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A day's date box. It keeps what's picked to itself and saves when you leave it (or press Enter):
 *  each day is filed under its date, so saving on every change rebuilt the box and closed the
 *  date picker as soon as you moved a month. */
function DayDate({ label, style, value, onSave }: { label: string; style: CSSProperties; value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const save = () => { if (v && v !== value) onSave(v); else setV(value); };
  return <input aria-label={label} type="date" style={style} value={v} onChange={e => setV(e.target.value)} onBlur={save}
    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />;
}

/** What the crew are doing that day: pick from the list or type; saved when you leave it. */
function DayText({ label, list, style, value, placeholder, onSave }: { label: string; list: string; style: CSSProperties; value: string; placeholder: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const save = () => { if (v.trim() !== value) onSave(v.trim()); };
  return <input aria-label={label} list={list} maxLength={40} style={style} value={v} placeholder={placeholder} onChange={e => setV(e.target.value)} onBlur={save}
    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />;
}
