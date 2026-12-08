"use client";
// A crew line on a hire's quote (5 Dec 2026): a role, how many people, how many days, and the
// charge and pay a day each. Picking a role from the space's crew rates fills the money in. When
// the hire is confirmed, the line becomes a crew job to fill (lib/crewOffers crewLinesToJobs).
// 8 Dec 2026, like Flex: its own day, start and finish times (the hours worked out from them), and
// priced by the hour (every hour charged, no break taken off) or by the day; with its profit.
import { input, muted } from "@/lib/twsUi";
import { crewLineFromRate, dayUnitsFor, hoursBetween } from "@/lib/crewLines";
import { gbp } from "./format";
import { CapBox, type LineCap } from "./CrewCapacity";

// units: days charged for each day worked (8 Dec 2026): 0.5 a half day, 1.5 a long day, worked out from
// the hours and changed by hand. activity: what they're doing that day (Load in, Performance…).
export type CrewLineForm = { role: string; people: string; days: string; date: string; start: string; end: string; unit: "day" | "hour"; rate: string; pay: string; units: string; activity: string };
export type CrewRatePick = { id: number; role: string; unit: string; hours: number | null; payRate: number | null; chargeRate: number | null; archived?: boolean };
type ChargeLike = { quantity: string; unitPrice: string; unitCost: string; crew?: CrewLineForm };

/** A charge's quantity: people × days (× the days charged for each, by the day) for a crew line, else as typed. */
export const chargeQty = (c: ChargeLike) => (c.crew ? (Number(c.crew.people) || 0) * (Number(c.crew.days) || 0) * (c.crew.unit === "hour" ? 1 : Number(c.crew.units) || 1) : Number(c.quantity) || 0);

/** A blank crew line, in a section (or none), on a day (or the hire's first). */
export const blankCrewLine = (section: number | null, date = "", from?: CrewLineForm) => ({ description: "", quantity: "1", unitPrice: "", unitCost: "", section,
  crew: { role: "", people: "1", days: "1", date: date || from?.date || "", start: from?.start ?? "", end: from?.end ?? "", unit: from?.unit ?? "day", rate: "", pay: "",
    units: String(dayUnitsFor(hoursBetween(from?.start, from?.end))), activity: from?.activity ?? "" } as CrewLineForm });

const r2 = (n: number) => Math.round(n * 100) / 100;
const str = (n: number | null | undefined) => (n == null ? "" : String(n));

/** A saved crew charge as the form's crew line (an hourly line's rate is its day's price ÷ its hours). */
export function crewForm(c: { unitPrice: number; unitCost?: number | null; crewRole?: string | null; crewPeople?: number | null; crewDays?: number | null; crewDate?: string | null; crewStart?: string | null; crewEnd?: string | null; crewUnit?: string | null; crewDayUnits?: number | null; crewActivity?: string | null }): CrewLineForm {
  const h = hoursBetween(c.crewStart, c.crewEnd), hourly = c.crewUnit === "hour" && !!h;
  return { role: c.crewRole ?? "", people: str(c.crewPeople ?? 1), days: str(c.crewDays ?? 1), date: c.crewDate?.slice(0, 10) ?? "", start: c.crewStart ?? "", end: c.crewEnd ?? "",
    unit: hourly ? "hour" : "day", rate: hourly ? str(r2(c.unitPrice / h)) : "", pay: hourly && c.unitCost != null ? str(r2(c.unitCost / h)) : "",
    units: str(c.crewDayUnits ?? 1), activity: c.crewActivity ?? "" };
}

/** The API's fields for a form crew line. */
export const crewBody = (c: CrewLineForm) => ({ crewRole: c.role, crewPeople: c.people || 1, crewDays: c.days || 1, crewDate: c.date || null, crewStart: c.start || null, crewEnd: c.end || null, crewUnit: c.unit === "hour" ? "hour" : null,
  crewDayUnits: c.unit === "hour" ? null : c.units || 1, crewActivity: c.activity || null });

export default function CrewLineRow<C extends ChargeLike>({ c, rates, onChange, onRemove, listId, showDate = true, showDays = true, showTimes = true, cap }: { c: C; rates: CrewRatePick[]; onChange: (patch: Partial<C>) => void; onRemove: () => void; listId: string; showDate?: boolean; showDays?: boolean; showTimes?: boolean; cap?: LineCap | null }) {
  const crew = c.crew!;
  const hours = hoursBetween(crew.start, crew.end);
  // An hourly line's day price and pay are its rates × its hours
  const perDay = (x: CrewLineForm) => {
    const h = hoursBetween(x.start, x.end);
    return x.unit === "hour" ? { unitPrice: x.rate.trim() === "" || !h ? "" : str(r2(Number(x.rate) * h)), unitCost: x.pay.trim() === "" || !h ? "" : str(r2(Number(x.pay) * h)) } : {};
  };
  const setCrew = (p: Partial<CrewLineForm>) => {
    let next = { ...crew, ...p };
    // Picking (or typing) a role on the rate card fills the charge and pay (an hourly rate stays by the hour)
    const rate = p.role !== undefined ? rates.find(r => !r.archived && r.role.toLowerCase() === p.role!.trim().toLowerCase()) : undefined;
    if (rate) {
      if (rate.unit === "hour") next = { ...next, unit: "hour", rate: str(rate.chargeRate), pay: str(rate.payRate) };
      else { const x = crewLineFromRate(rate); onChange({ crew: { ...next, unit: "day" }, unitPrice: str(x.unitPrice), unitCost: str(x.unitCost) } as Partial<C>); return; }
    }
    // New times work out the days charged again (½ up to 5 hours, 1 up to 10, 1½ up to 15); type over it to change it
    if (p.start !== undefined || p.end !== undefined) next = { ...next, units: String(dayUnitsFor(hoursBetween(next.start, next.end))) };
    // Switching to by the hour starts from the day's price ÷ the hours
    if (p.unit === "hour" && crew.unit !== "hour") { const h = hoursBetween(next.start, next.end); next = { ...next, rate: h && c.unitPrice ? str(r2(Number(c.unitPrice) / h)) : "", pay: h && c.unitCost ? str(r2(Number(c.unitCost) / h)) : "" }; }
    onChange({ crew: next, ...perDay(next) } as Partial<C>);
  };
  const qty = chargeQty(c), amount = qty * (Number(c.unitPrice) || 0);
  const cost = c.unitCost.trim() === "" ? null : qty * (Number(c.unitCost) || 0);
  const profit = cost == null ? null : amount - cost;
  const hourly = crew.unit === "hour";
  const small = { ...input, padding: "4px 6px" };
  return (
    <div className="flex flex-col gap-1.5 py-1.5" role="group" aria-label={`Crew line${crew.role ? `: ${crew.role}` : ""}`} style={{ borderBottom: "1px dashed var(--tws-line)" }}>
      {/* Three parts so it reads well at any width: "Crew" + its staffing box on the left, the line's
          details in the middle (which wrap into two neat groups on narrower screens), and the total over
          its profit on the right, with the remove button */}
      <div className="flex gap-2 items-start">
        <span className="flex flex-col items-center gap-1 shrink-0 pt-1" style={{ minWidth: 36 }}>
          <span className="text-xs font-bold px-1.5 py-0.5" style={{ background: "var(--tws-tint)" }}>Crew</span>
          <CapBox cap={cap} />
        </span>
        <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {/* Who and when */}
        <div className="flex flex-wrap items-center gap-2" style={{ flex: "1 1 340px", minWidth: 0 }}>
        {/* People × role kept together on one line */}
        <span className="flex items-center gap-2" style={{ flex: "1 1 220px", minWidth: 0 }}>
        <input aria-label="Crew people" style={{ ...input, width: 52 }} inputMode="numeric" value={crew.people} onChange={e => setCrew({ people: e.target.value })} title="How many people" />
        <span className="text-xs" style={muted}>×</span>
        <input aria-label="Crew role" list={listId} style={{ ...input, flex: 1, minWidth: 100, width: "100%" }} placeholder="Role, e.g. Stage crew" value={crew.role} onChange={e => setCrew({ role: e.target.value })} />
        <span className="text-xs font-semibold shrink-0" style={{ minWidth: 32 }} aria-label="Hours a day">{hours ? `${hours} h` : ""}</span>
        </span>
        {showDate && <label className="flex items-center gap-1 text-xs" style={muted}>day<input aria-label="Crew day" type="date" style={{ ...small, width: 140 }} value={crew.date} onChange={e => setCrew({ date: e.target.value })} /></label>}
        {showTimes && <><label className="flex items-center gap-1 text-xs" style={muted}>start<input aria-label="Crew start time" type="time" style={{ ...small, width: 96 }} value={crew.start} onChange={e => setCrew({ start: e.target.value })} /></label>
        <label className="flex items-center gap-1 text-xs" style={muted}>finish<input aria-label="Crew finish time" type="time" style={{ ...small, width: 96 }} value={crew.end} onChange={e => setCrew({ end: e.target.value })} /></label></>}
        {showDays && <label className="flex items-center gap-1 text-xs" style={muted}>days<input aria-label="Crew days" style={{ ...input, width: 52 }} inputMode="decimal" value={crew.days} onChange={e => setCrew({ days: e.target.value })} title="Days in a row from its day" /></label>}
        </div>
        {/* How it's charged */}
        <div className="flex flex-wrap items-center gap-2" style={{ minWidth: 0 }}>
        <select aria-label="Crew charged by" style={{ ...small, width: "auto" }} value={crew.unit} onChange={e => setCrew({ unit: e.target.value as "day" | "hour" })}>
          <option value="day">Day rate</option><option value="hour" disabled={!hours}>Hourly rate</option></select>
        {/* Days charged for each day by the day: worked out from the hours, typed over when needed */}
        {!hourly && <label className="flex items-center gap-1 text-xs whitespace-nowrap" style={muted} title="Days charged for each day: 1 a day, 0.5 a half day, 1.5 a long day. Worked out from the hours; type over it to change it.">× days
          <input aria-label="Days charged each day" style={{ ...input, width: 52 }} inputMode="decimal" value={crew.units} onChange={e => setCrew({ units: e.target.value })} /></label>}
        {/* The charge (the crew's pay comes from the rate card and isn't shown; it gives the profit) */}
        <span className="flex flex-wrap items-center gap-2">
        {hourly ? (<>
          <label className="flex items-center gap-1 text-xs whitespace-nowrap" style={muted}>£ an hour<input aria-label="Crew charge an hour" style={{ ...input, width: 62 }} inputMode="decimal" value={crew.rate} onChange={e => setCrew({ rate: e.target.value })} /></label>
        </>) : (<>
          <label className="flex items-center gap-1 text-xs whitespace-nowrap" style={muted}>£ a day<input aria-label="Crew charge a day" style={{ ...input, width: 68 }} inputMode="decimal" value={c.unitPrice} onChange={e => onChange({ unitPrice: e.target.value } as Partial<C>)} /></label>
        </>)}
        </span>
        </div>
        </div>
        {/* On the right: the line's total in bold, its profit just under it */}
        <span className="flex flex-col items-end shrink-0 pt-1 text-right" style={{ minWidth: 80, maxWidth: "clamp(80px, 18%, 170px)" }}>
          <span className="text-sm font-bold">{gbp(amount)}</span>
          <span className="text-xs" style={muted} aria-label="Profit" title={cost == null ? "No pay for this role on the rate card, so no profit shown" : `Crew pay from the rate card: ${gbp(Number(c.unitCost) || 0)} a day each`}>{profit != null && amount ? `profit ${gbp(profit)} (${((profit / amount) * 100).toFixed(1)}%)` : ""}</span>
        </span>
        <button type="button" onClick={onRemove} title="Remove this line" aria-label="Remove this crew line" className="text-sm font-bold px-1 pt-1 shrink-0" style={{ color: "var(--tws-bad-ink)" }}>✕</button>
      </div>
      {hourly && !hours && <p className="text-xs" style={{ color: "var(--tws-warn-ink)" }}>Give a start and finish time to charge by the hour.</p>}
      <datalist id={listId}>{rates.filter(r => !r.archived).map(r => <option key={r.id} value={r.role} />)}</datalist>
    </div>
  );
}
