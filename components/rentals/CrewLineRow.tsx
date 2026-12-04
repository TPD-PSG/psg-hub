"use client";
// A crew line on a hire's quote (5 Dec 2026): a role, how many people, how many days, and the
// charge and pay a day each. Picking a role from the space's crew rates fills the money in. When
// the hire is confirmed, the line becomes a crew job to fill (lib/crewOffers crewLinesToJobs).
import { input, muted } from "@/lib/twsUi";
import { crewLineFromRate } from "@/lib/crewLines";
import { gbp } from "./format";

export type CrewLineForm = { role: string; people: string; days: string };
export type CrewRatePick = { id: number; role: string; unit: string; hours: number | null; payRate: number | null; chargeRate: number | null; archived?: boolean };
type ChargeLike = { quantity: string; unitPrice: string; unitCost: string; crew?: CrewLineForm };

/** A charge's quantity: people × days for a crew line, else as typed. */
export const chargeQty = (c: ChargeLike) => (c.crew ? (Number(c.crew.people) || 0) * (Number(c.crew.days) || 0) : Number(c.quantity) || 0);

/** A blank crew line, in a section (or none). */
export const blankCrewLine = (section: number | null) => ({ description: "", quantity: "1", unitPrice: "", unitCost: "", section, crew: { role: "", people: "1", days: "1" } });

const str = (n: number | null) => (n == null ? "" : String(n));

export default function CrewLineRow<C extends ChargeLike>({ c, rates, onChange, onRemove, listId }: { c: C; rates: CrewRatePick[]; onChange: (patch: Partial<C>) => void; onRemove: () => void; listId: string }) {
  const crew = c.crew!;
  const setCrew = (p: Partial<CrewLineForm>) => {
    const next = { ...crew, ...p };
    // Picking (or typing) a role on the rate card fills the charge and pay a day
    const rate = p.role !== undefined ? rates.find(r => !r.archived && r.role.toLowerCase() === p.role!.trim().toLowerCase()) : undefined;
    if (rate) { const x = crewLineFromRate(rate); onChange({ crew: next, unitPrice: str(x.unitPrice), unitCost: str(x.unitCost) } as Partial<C>); }
    else onChange({ crew: next } as Partial<C>);
  };
  const amount = chargeQty(c) * (Number(c.unitPrice) || 0);
  return (
    <div className="flex gap-2 items-center flex-wrap" role="group" aria-label={`Crew line${crew.role ? `: ${crew.role}` : ""}`}>
      <span className="text-xs font-bold px-1.5 py-0.5" style={{ background: "var(--tws-tint)" }}>Crew</span>
      <input aria-label="Crew role" list={listId} style={{ ...input, flex: 1, minWidth: 150 }} placeholder="Role, e.g. Lighting technician" value={crew.role} onChange={e => setCrew({ role: e.target.value })} />
      <label className="flex items-center gap-1 text-xs" style={muted}>people<input aria-label="Crew people" style={{ ...input, width: 52 }} inputMode="numeric" value={crew.people} onChange={e => setCrew({ people: e.target.value })} /></label>
      <label className="flex items-center gap-1 text-xs" style={muted}>days<input aria-label="Crew days" style={{ ...input, width: 52 }} inputMode="decimal" value={crew.days} onChange={e => setCrew({ days: e.target.value })} /></label>
      <label className="flex items-center gap-1 text-xs" style={muted}>£ a day<input aria-label="Crew charge a day" style={{ ...input, width: 76 }} inputMode="decimal" value={c.unitPrice} onChange={e => onChange({ unitPrice: e.target.value } as Partial<C>)} /></label>
      <label className="flex items-center gap-1 text-xs" style={muted}>pay a day<input aria-label="Crew pay a day" style={{ ...input, width: 76 }} inputMode="decimal" placeholder="0" value={c.unitCost} onChange={e => onChange({ unitCost: e.target.value } as Partial<C>)} /></label>
      <span className="text-sm font-bold w-20 text-right">{gbp(amount)}</span>
      <button type="button" onClick={onRemove} className="text-xs font-semibold px-1" style={{ color: "var(--tws-bad-ink)" }}>Remove</button>
      <datalist id={listId}>{rates.filter(r => !r.archived).map(r => <option key={r.id} value={r.role} />)}</datalist>
    </div>
  );
}
